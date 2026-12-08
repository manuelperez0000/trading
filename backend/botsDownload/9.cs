#region Using declarations
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media;
using System.Xml.Serialization;
using System.Globalization;
using System.IO;
using System.Net;
using NinjaTrader.Cbi;
using NinjaTrader.Gui;
using NinjaTrader.Gui.Chart;
using NinjaTrader.Gui.SuperDom;
using NinjaTrader.Gui.Tools;
using NinjaTrader.Data;
using NinjaTrader.NinjaScript;
using NinjaTrader.Core.FloatingPoint;
using NinjaTrader.NinjaScript.Indicators;
using NinjaTrader.NinjaScript.DrawingTools;
#endregion

// FibMTFBotV2 — Estrategia multitemporal (1H contexto / 15m Fibonacci / 1m agregados)
// Aplicar a un gráfico de 1 MINUTO (serie principal). Las series de 15m y 60m se añaden solas.
// Todos los horarios se expresan en hora Central (CT), sin importar la zona horaria del PC.
//
// Versión con licencia: al habilitar el bot se pide correo y contraseña. Los parámetros de la
// estrategia se descargan del servidor tras el login y no existen en este código. Solo se operan
// órdenes mientras la membresía (hora del servidor) siga vigente.

namespace NinjaTrader.NinjaScript.Strategies
{
	public class FibMTFBotV2 : Strategy
	{
		#region Configuración del bot (único bloque editable)
		// ID de este bot en el servidor (se envía como "botId" en el login).
		private const string BotId = "9";
		// Endpoint de login (cambiar por la URL de producción al publicar).
		private const string LoginUrl = "http://localhost:3000/api/v1/botRequest/botLogin";
		// Cada cuántos minutos se revalida la membresía contra el servidor mientras el bot corre.
		private const int RevalidateMinutes = 10;
		#endregion

		// Índices de series
		private const int BIP_1M  = 0;
		private const int BIP_15M = 1;
		private const int BIP_1H  = 2;

		private const string SIG_L1 = "FL1";
		private const string SIG_L2 = "FL2";
		private const string SIG_ADD = "ADD";

		// Indicadores
		private EMA ema50H, ema100H, emaFast1m, emaSlow1m;

		// Contexto 1H
		private int    direction;          // 1 = compra, -1 = venta, 0 = sin dirección
		private bool   emaBull, emaBear;
		private double structHigh, structLow;
		private bool   structReady;

		// Estado del Fibonacci / grupo actual
		private bool     fibActive;        // hay un Fibonacci vivo (pendiente o con posiciones)
		private bool     fibDead;          // invalidado: no más órdenes, solo gestionar lo abierto
		private bool     groupConsumed;    // se llenó la primera orden del grupo
		private int      fibDir;
		private double   origin, extreme;
		private double   lvl1, lvl2, stopL1, stopL2, tgtL1, tgtL2;
		private Order    oL1, oL2;
		private int      addsCount;
		private int      qtyL1, qtyL2;

		private readonly Dictionary<string, double> entryPx      = new Dictionary<string, double>(); // precio real de llenado
		private readonly Dictionary<string, double> plannedEntry = new Dictionary<string, double>(); // precio previsto de entrada
		private readonly Dictionary<string, double> stopPx       = new Dictionary<string, double>();
		private readonly Dictionary<string, double> targetPx     = new Dictionary<string, double>();
		private readonly Dictionary<string, int>    qtyBySig     = new Dictionary<string, int>();
		private readonly Dictionary<string, double> structStopPx = new Dictionary<string, double>(); // stop estructural (para el 1:1)
		private double   structStopL1, structStopL2;
		private double   groupRealizedLoss;  // pérdidas ya cerradas del grupo actual ($, positivo)

		// Dibujo del swing (máximo / mínimo)
		private int      fibId;              // número de Fibonacci, para que cada dibujo tenga su propio tag
		private DateTime originTime, extremeTime;
		private readonly Dictionary<string, DateTime> planStart = new Dictionary<string, DateTime>(); // inicio del dibujo TP/SL
		private readonly HashSet<string> openSignals = new HashSet<string>();

		// Control diario
		private DateTime     tradingDay = DateTime.MinValue;
		private int          groupsToday;
		private bool         lossLockToday;   // hubo una operación perdedora hoy: no se abren más grupos
		private readonly Dictionary<string, double> exitPnl = new Dictionary<string, double>(); // P&L acumulado de la salida en curso
		private bool         cutNoNewDone, cutCancelDone, cutFlattenDone;
		private TimeZoneInfo ctZone;

		// Licencia / sesión
		private bool   authorized;                       // login correcto y configuración cargada
		private readonly object licLock = new object();
		private DateTime licExpiresUtc = DateTime.MinValue;   // vencimiento de la membresía (UTC, dado por el servidor)
		private DateTime licServerUtc  = DateTime.MinValue;   // hora del servidor en la última validación
		private System.Diagnostics.Stopwatch licWatch;        // tiempo transcurrido desde esa validación (inmune a cambios del reloj del PC)
		private bool   expiryNotified;
		private string authEmail, authPassword;
		private System.Threading.Timer revalTimer;

		protected override void OnStateChange()
		{
			if (State == State.SetDefaults)
			{
				Calculate                    = Calculate.OnBarClose;
				EntryHandling                = EntryHandling.UniqueEntries;
				OrderFillResolution          = OrderFillResolution.Standard;
				StartBehavior                = StartBehavior.WaitUntilFlat;
				TimeInForce                  = TimeInForce.Gtc;
				RealtimeErrorHandling        = RealtimeErrorHandling.StopCancelClose;

				Description                  = "Estrategia algorítmica oficial para NinjaTrader 8.";
				Name                         = "FibMTFBotV2";
				IsInstantiatedOnEachOptimizationIteration = true;
			}
			else if (State == State.Configure)
			{
				AuthenticateAndLoadConfig();   // login + parámetros desde el servidor
				AddDataSeries(BarsPeriodType.Minute, 15);
				AddDataSeries(BarsPeriodType.Minute, 60);
			}
			else if (State == State.DataLoaded)
			{
				if (!authorized) return;
				ema50H    = EMA(BarsArray[BIP_1H], 50);
				ema100H   = EMA(BarsArray[BIP_1H], 100);
				emaFast1m = EMA(BarsArray[BIP_1M], EmaFast1mPeriod);
				emaSlow1m = EMA(BarsArray[BIP_1M], EmaSlow1mPeriod);
				ctZone    = TimeZoneInfo.FindSystemTimeZoneById("Central Standard Time");
			}
			else if (State == State.Terminated)
			{
				StopRevalidation();
			}
		}

		protected override void OnBarUpdate()
		{
			if (!authorized)
			{
				if (BarsInProgress == 0)
					Draw.TextFixed(this, "TrendStatus", "Bot sin autorizar: inicia sesión al habilitar la estrategia.", TextPosition.TopLeft,
						Brushes.OrangeRed, new SimpleFont("Arial", 12) { Bold = true }, Brushes.Transparent, Brushes.Black, 40);
				return;
			}

			if (CurrentBars[BIP_1M] < BarsRequiredToTrade
				|| CurrentBars[BIP_15M] < SwingLookback15m + 2
				|| CurrentBars[BIP_1H] < Math.Max(101, StructLookback1H + 1))
				return;

			if (BarsInProgress == BIP_1H)       On1H();
			else if (BarsInProgress == BIP_15M) On15m();
			else if (BarsInProgress == BIP_1M)  On1m();
		}

		#region 1H — Contexto y estructura
		private void On1H()
		{
			double c = Closes[BIP_1H][0];
			emaBull = c > ema50H[0] && c > ema100H[0];
			emaBear = c < ema50H[0] && c < ema100H[0];

			// Máximo / mínimo estructural de las últimas N velas de 1H cerradas
			structHigh  = MAX(Highs[BIP_1H], StructLookback1H)[0];
			structLow   = MIN(Lows[BIP_1H],  StructLookback1H)[0];
			structReady = true;
		}

		// La ruptura se detecta intravela (con las velas de 1m) contra la estructura de 1H
		private void CheckStructureBreak()
		{
			if (!structReady) return;

			int newDir = direction;
			if (High[0] > structHigh && emaBull)     newDir = 1;
			else if (Low[0] < structLow && emaBear)  newDir = -1;

			if (newDir != direction)
				OnContextChange(newDir);
		}

		private void OnContextChange(int newDir)
		{
			int old = direction;
			direction = newDir;
			DrawTrendChange(newDir);
			if (old == 0 || !fibActive) return;

			// El Fibonacci pertenece al contexto anterior: no se abren más entradas
			CancelPendingEntries();

			if (!groupConsumed)
			{
				ResetFib();
				return;
			}

			fibDead = true;

			// Posiciones abiertas: objetivos a ratio conservador 1:1, medido con el stop ESTRUCTURAL
			// (el stop en dólares es demasiado ajustado y dejaría el objetivo a pocos ticks).
			foreach (string sig in openSignals.ToList())
			{
				if (!entryPx.ContainsKey(sig)) continue;
				double e = entryPx[sig];
				double s = structStopPx.ContainsKey(sig) ? structStopPx[sig]
				         : stopPx.ContainsKey(sig)       ? stopPx[sig] : double.NaN;
				if (double.IsNaN(s)) continue;

				double t = Round(e + (e - s));   // vale para compras y ventas

				// Solo acercar el objetivo, nunca alejarlo del original
				if (targetPx.ContainsKey(sig))
				{
					double cur = targetPx[sig];
					bool closer = fibDir == 1 ? t < cur : t > cur;
					if (!closer) continue;
				}
				SetProfitTarget(sig, CalculationMode.Price, t);
				targetPx[sig] = t;
			}
			Dbg(string.Format("{0} Cambio de contexto {1} -> {2}. Objetivos ajustados a 1:1.", Time[0], old, newDir));
		}
		#endregion

		#region 15m — Swings y Fibonacci
		private void On15m()
		{
			if (direction == 0 || fibActive || groupsToday >= MaxGroupsPerDay || !CanTrade()) return;
			// Tras una operación perdedora no se abren más grupos el resto del día
			if (StopGroupsAfterLoss && lossLockToday) return;

			int hhmm = ToHHMM(Times[BIP_15M][0]);
			if (!CanOpenGroup(hhmm)) return;

			bool redCandle   = Closes[BIP_15M][0] < Opens[BIP_15M][0];
			bool greenCandle = Closes[BIP_15M][0] > Opens[BIP_15M][0];

			int lowAgo  = LowestBar(Lows[BIP_15M],  SwingLookback15m);
			int highAgo = HighestBar(Highs[BIP_15M], SwingLookback15m);

			if (direction == 1 && redCandle && lowAgo > highAgo)
			{
				// Swing alcista: origen = mínimo, extremo = máximo posterior
				TryCreateFib(1, Lows[BIP_15M][lowAgo], Highs[BIP_15M][highAgo], Times[BIP_15M][lowAgo], Times[BIP_15M][highAgo]);
			}
			else if (direction == -1 && greenCandle && highAgo > lowAgo)
			{
				// Swing bajista: origen = máximo, extremo = mínimo posterior
				TryCreateFib(-1, Highs[BIP_15M][highAgo], Lows[BIP_15M][lowAgo], Times[BIP_15M][highAgo], Times[BIP_15M][lowAgo]);
			}
		}

		private void TryCreateFib(int dir, double org, double ext, DateTime orgTime, DateTime extTime)
		{
			if (!CanTrade()) return;
			if (Math.Abs(ext - org) < MinSwingTicks * TickSize) return;

			fibDir = dir;
			origin = org;
			extreme = ext;
			// Las velas de 15m tienen la hora de CIERRE: el dibujo empieza en la apertura de esa vela
			originTime  = orgTime.AddMinutes(-15);
			extremeTime = extTime.AddMinutes(-15);
			RecalcLevels();

			// El precio aún debe estar por encima (compras) / debajo (ventas) del nivel 1
			double c = Closes[BIP_15M][0];
			if ((dir == 1 && c <= lvl1) || (dir == -1 && c >= lvl1)) return;

			fibActive     = true;
			fibDead       = false;
			groupConsumed = false;
			addsCount     = 0;
			entryPx.Clear();
			plannedEntry.Clear();
			stopPx.Clear();
			targetPx.Clear();
			qtyBySig.Clear();
			structStopPx.Clear();
			planStart.Clear();
			openSignals.Clear();
			groupRealizedLoss = 0;

			SubmitEntries();
			fibId++;
			DrawSwing(Times[BIP_15M][0]);   // dibujar máximo y mínimo al colocar las dos entradas
			DrawTrades(Times[BIP_15M][0]);  // dibujar profit target y stop loss de cada entrada
			Dbg(string.Format("{0} Nuevo Fibonacci {1}: origen {2} extremo {3} | N1={4} N2={5}",
				Times[BIP_15M][0], dir == 1 ? "COMPRA" : "VENTA", origin, extreme, lvl1, lvl2));
		}

		private void RecalcLevels()
		{
			double range = extreme - origin;               // negativo en ventas
			double off   = StopOffsetPoints * fibDir;

			lvl1 = Round(extreme - FibLevel1 * range);
			lvl2 = Round(extreme - FibLevel2 * range);

			// Stops estructurales: solo sirven para medir el objetivo (RATIO_RB)
			structStopL1 = Round(lvl1 - off);    // detrás del nivel 1
			structStopL2 = Round(origin - off);    // 2 pts detrás del origen del swing
			tgtL1 = Round(lvl1 + RatioRB * (lvl1 - structStopL1));
			tgtL2 = Round(lvl2 + RatioRB * (lvl2 - structStopL2));

			// Contratos para ganar ProfitTargetUSD; stop final para perder MaxRiskUSD / 2 (dos operaciones)
			double riskPerOp = MaxRiskUSD / 2.0;
			qtyL1  = QtyForProfit(lvl1, tgtL1);
			qtyL2  = QtyForProfit(lvl2, tgtL2);

			// Límite de contratos TOTALES: nivel 1 + nivel 2 no pueden superar MaxTotalContracts
			int maxTotal = Math.Max(2, MaxTotalContracts);
			qtyL1 = Math.Min(qtyL1, maxTotal - 1);
			qtyL2 = Math.Max(1, Math.Min(qtyL2, maxTotal - qtyL1));

			stopL1 = StopForRisk(lvl1, ref qtyL1, riskPerOp);
			stopL2 = StopForRisk(lvl2, ref qtyL2, riskPerOp);
		}

		private void SubmitEntries()
		{
			RegisterPlan(SIG_L1, lvl1, stopL1, tgtL1, qtyL1);
			RegisterPlan(SIG_L2, lvl2, stopL2, tgtL2, qtyL2);
			structStopPx[SIG_L1] = structStopL1;
			structStopPx[SIG_L2] = structStopL2;

			if (fibDir == 1)
			{
				oL1 = EnterLongLimit(BIP_1M, true, qtyL1, lvl1, SIG_L1);
				oL2 = EnterLongLimit(BIP_1M, true, qtyL2, lvl2, SIG_L2);
			}
			else
			{
				oL1 = EnterShortLimit(BIP_1M, true, qtyL1, lvl1, SIG_L1);
				oL2 = EnterShortLimit(BIP_1M, true, qtyL2, lvl2, SIG_L2);
			}
		}

		// Guarda el plan de una operación y coloca su stop/objetivo
		private void RegisterPlan(string sig, double entry, double stop, double tgt, int qty)
		{
			SetStopLoss(sig, CalculationMode.Price, stop, false);
			SetProfitTarget(sig, CalculationMode.Price, tgt);
			plannedEntry[sig] = entry;
			stopPx[sig]       = stop;
			targetPx[sig]     = tgt;
			qtyBySig[sig]     = qty;
			if (!planStart.ContainsKey(sig)) planStart[sig] = Times[BarsInProgress][0];

			double ppc = Math.Abs(tgt - entry) * Instrument.MasterInstrument.PointValue;
			Dbg(string.Format("{0} Plan {1}: {2} contratos | entrada {3} stop {4} objetivo {5} | +${6:0.00} / -${7:0.00}",
				Time[0], sig, qty, entry, stop, tgt, ppc * qty,
				Math.Abs(entry - stop) * Instrument.MasterInstrument.PointValue * qty));
		}

		// Swing dinámico: si el precio extiende el extremo antes de cualquier llenado, se recalculan los niveles
		private void UpdatePendingOrders()
		{
			if (!CanTrade()) return;
			if (IsWorking(oL1))
			{
				RegisterPlan(SIG_L1, lvl1, stopL1, tgtL1, qtyL1);
				structStopPx[SIG_L1] = structStopL1;
				ChangeOrder(oL1, qtyL1, lvl1, 0);
			}
			if (IsWorking(oL2))
			{
				RegisterPlan(SIG_L2, lvl2, stopL2, tgtL2, qtyL2);
				structStopPx[SIG_L2] = structStopL2;
				ChangeOrder(oL2, qtyL2, lvl2, 0);
			}
		}
		#endregion

		#region 1m — Ejecución, horarios y agregados
		private void On1m()
		{
			DateTime ct = ToCT(Time[0]);
			int hhmm = ct.Hour * 100 + ct.Minute;

			// Día operativo de futuros: arranca a las 17:00 CT
			DateTime td = ct.Hour >= 17 ? ct.Date.AddDays(1) : ct.Date;
			if (td != tradingDay)
			{
				tradingDay     = td;
				groupsToday    = 0;
				lossLockToday  = false;
				cutNoNewDone   = cutCancelDone = cutFlattenDone = false;
			}

			if (Position.MarketPosition == MarketPosition.Flat)
				openSignals.Clear();

			// ---- Membresía vencida o revocada: no se coloca ninguna orden nueva ----
			// Las posiciones ya abiertas conservan su stop y objetivo; se cancelan las entradas pendientes.
			if (!CanTrade())
			{
				if (!expiryNotified)
				{
					expiryNotified = true;
					Print(string.Format("{0} Membresía vencida o no vigente: el bot no colocará más órdenes.", Time[0]));
				}
				CancelPendingEntries();
				if (fibActive)
				{
					if (!groupConsumed) ResetFib();
					else fibDead = true;
				}
			}

			// ---- Cortes horarios obligatorios ----
			if (InWindow(hhmm, FlattenTimeCT))
			{
				if (!cutFlattenDone)
				{
					CancelPendingEntries();
					Flatten();
					if (fibActive) fibDead = true;
					cutFlattenDone = true;
					Dbg(string.Format("{0} {1} CT: cierre forzado de posiciones.", Time[0], FlattenTimeCT));
				}
				CheckGroupEnd();
				return;
			}

			if (InWindow(hhmm, CancelPendingTimeCT) && !cutCancelDone)
			{
				CancelPendingEntries();
				if (fibActive) fibDead = true;
				cutCancelDone = true;
				Dbg(string.Format("{0} {1} CT: cancelación masiva de órdenes límite pendientes.", Time[0], CancelPendingTimeCT));
			}

			if (InWindow(hhmm, NoNewGroupsTimeCT) && !cutNoNewDone)
			{
				// Un Fibonacci sin llenar abriría un grupo nuevo: se cancela
				if (fibActive && !groupConsumed)
				{
					CancelPendingEntries();
					ResetFib();
				}
				cutNoNewDone = true;
			}

			// ---- Horario sin operar (NoTradeStartCT - NoTradeEndCT) ----
			// Un Fibonacci sin llenar abriría un grupo nuevo dentro del horario bloqueado: se cancela.
			// Las posiciones ya abiertas siguen con su stop y objetivo.
			if (InNoTradeWindow(hhmm) && fibActive && !groupConsumed)
			{
				CancelPendingEntries();
				ResetFib();
				Dbg(string.Format("{0} Horario sin operar ({1}-{2} CT): se cancela el Fibonacci pendiente.", Time[0], NoTradeStartCT, NoTradeEndCT));
			}

			// ---- Contexto 1H (ruptura intravela) ----
			CheckStructureBreak();
			DrawTrendStatus();

			// ---- Gestión del Fibonacci activo ----
			if (fibActive && !fibDead)
			{
				bool invalid = fibDir == 1 ? Low[0] < origin : High[0] > origin;
				if (invalid)
				{
					CancelPendingEntries();
					if (!groupConsumed) ResetFib();
					else fibDead = true;
					Dbg(string.Format("{0} Fibonacci invalidado: el precio rompió el origen {1}.", Time[0], origin));
				}
				else if (!groupConsumed)
				{
					bool newExtreme = fibDir == 1 ? High[0] > extreme : Low[0] < extreme;
					if (newExtreme)
					{
						extreme = fibDir == 1 ? High[0] : Low[0];
						extremeTime = Time[0].AddMinutes(-1);   // apertura de la vela de 1m que marcó el nuevo extremo
						RecalcLevels();
						UpdatePendingOrders();
					}
				}
			}

			// ---- Agregados de 1 minuto ----
			// v2: no agregar si el Fibonacci quedó invalidado (cambio de contexto / origen roto)
			if (fibActive && groupConsumed && !fibDead && !InWindow(hhmm, CancelPendingTimeCT) && !InNoTradeWindow(hhmm))
				TryAddOn();

			DrawFib();
			CheckGroupEnd();
		}

		private void TryAddOn()
		{
			if (!CanTrade()) return;
			if (addsCount >= MaxAddsPerGroup) return;

			bool mainOpen = openSignals.Contains(SIG_L1) || openSignals.Contains(SIG_L2);
			if (!mainOpen) return;
			if (fibDir == 1 && Position.MarketPosition != MarketPosition.Long) return;
			if (fibDir == -1 && Position.MarketPosition != MarketPosition.Short) return;

			// Stop heredado de la entrada principal más profunda que siga abierta
			string mainSig = openSignals.Contains(SIG_L2) ? SIG_L2 : SIG_L1;
			if (!stopPx.ContainsKey(mainSig)) return;
			double inhStop = stopPx[mainSig];

			bool signal;
			if (fibDir == 1)
			{
				bool cross        = CrossAbove(emaFast1m, emaSlow1m, 1) && Close[0] > Open[0];
				bool continuation = emaFast1m[0] > emaSlow1m[0] && Close[0] > Open[0] && Close[0] > MAX(High, 3)[1];
				signal = (cross || continuation) && Close[0] > inhStop + 4 * TickSize;
			}
			else
			{
				bool cross        = CrossBelow(emaFast1m, emaSlow1m, 1) && Close[0] < Open[0];
				bool continuation = emaFast1m[0] < emaSlow1m[0] && Close[0] < Open[0] && Close[0] < MIN(Low, 3)[1];
				signal = (cross || continuation) && Close[0] < inhStop - 4 * TickSize;
			}
			if (!signal) return;

			// Riesgo repartido: con el agregado hay una operación activa más.
			// v2: el riesgo disponible descuenta las pérdidas ya realizadas en este grupo,
			// así MaxRiskUSD es un tope real por grupo.
			double riskLeft = MaxRiskUSD - groupRealizedLoss;
			int    nOps      = ActiveOpsCount() + 1;
			double riskPerOp = riskLeft / nOps;
			double tickValue = Instrument.MasterInstrument.PointValue * TickSize;
			if (riskPerOp < tickValue) return;   // no queda riesgo suficiente ni para 1 contrato / 1 tick

			// v2: contratos disponibles dentro del límite total
			int freeQty = MaxTotalContracts - CommittedContracts();
			if (freeQty < 1) return;

			double entry = Close[0];
			double tgt   = Round(entry + RatioRB * (entry - inhStop));   // objetivo medido con el stop heredado
			int    qty   = Math.Min(QtyForProfit(entry, tgt), freeQty);
			double stop  = StopForRisk(entry, ref qty, riskPerOp);

			addsCount++;
			string sig   = SIG_ADD + addsCount;

			// Nunca más lejos que el stop heredado
			stop = fibDir == 1 ? Math.Max(stop, inhStop) : Math.Min(stop, inhStop);

			// Acercar los stops de las operaciones que ya están activas
			RebalanceStops(riskPerOp);

			RegisterPlan(sig, entry, stop, tgt, qty);
			structStopPx[sig] = inhStop;   // referencia estructural del agregado = stop heredado

			if (fibDir == 1) EnterLong(BIP_1M, qty, sig);
			else             EnterShort(BIP_1M, qty, sig);

			Dbg(string.Format("{0} Micro-agregado {1}: {2} operaciones activas, riesgo ${3:0.00} cada una.",
				Time[0], sig, nOps, riskPerOp));
		}

		// Operaciones del grupo abiertas o pendientes de llenarse
		private int ActiveOpsCount()
		{
			int n = openSignals.Count;
			if (IsWorking(oL1) && !openSignals.Contains(SIG_L1)) n++;
			if (IsWorking(oL2) && !openSignals.Contains(SIG_L2)) n++;
			return n;
		}

		// Contratos comprometidos: posición abierta + parte sin llenar de las límites pendientes
		private int CommittedContracts()
		{
			int n = Position.MarketPosition == MarketPosition.Flat ? 0 : Position.Quantity;
			if (IsWorking(oL1)) n += Math.Max(0, oL1.Quantity - oL1.Filled);
			if (IsWorking(oL2)) n += Math.Max(0, oL2.Quantity - oL2.Filled);
			return n;
		}

		// Ajusta todos los stops activos a riskPerOp. Solo los acerca, nunca los aleja.
		private void RebalanceStops(double riskPerOp)
		{
			var sigs = new HashSet<string>(openSignals);
			if (IsWorking(oL1)) sigs.Add(SIG_L1);
			if (IsWorking(oL2)) sigs.Add(SIG_L2);

			foreach (string sig in sigs)
			{
				if (!qtyBySig.ContainsKey(sig) || !stopPx.ContainsKey(sig)) continue;

				bool   isOpen  = openSignals.Contains(sig);
				double entry   = isOpen && entryPx.ContainsKey(sig) ? entryPx[sig]
				               : plannedEntry.ContainsKey(sig) ? plannedEntry[sig] : 0;
				if (entry == 0) continue;

				double newStop = StopForRiskFixedQty(entry, qtyBySig[sig], riskPerOp);
				double curStop = stopPx[sig];
				bool   tighter = fibDir == 1 ? newStop > curStop : newStop < curStop;
				if (!tighter) continue;

				// Si el nuevo stop ya quedó atrás del precio, la operación se cierra a mercado
				bool crossed = isOpen && (fibDir == 1 ? newStop >= Close[0] : newStop <= Close[0]);
				if (crossed)
				{
					if (fibDir == 1) ExitLong("AjusteRiesgo", sig);
					else             ExitShort("AjusteRiesgo", sig);
					Dbg(string.Format("{0} {1} cerrada: el stop de ${2:0.00} ya estaba superado.", Time[0], sig, riskPerOp));
					continue;
				}

				SetStopLoss(sig, CalculationMode.Price, newStop, false);
				stopPx[sig] = newStop;
				Dbg(string.Format("{0} Stop de {1} ajustado {2} -> {3} (riesgo ${4:0.00}).", Time[0], sig, curStop, newStop, riskPerOp));
			}
		}

		// El grupo termina cuando no quedan posiciones ni órdenes de entrada vivas
		private void CheckGroupEnd()
		{
			if (!fibActive) return;
			if (Position.MarketPosition != MarketPosition.Flat) return;
			if (IsWorking(oL1) || IsWorking(oL2)) return;
			if (groupConsumed || fibDead) ResetFib();
		}
		#endregion

		#region Eventos de órdenes
		protected override void OnOrderUpdate(Order order, double limitPrice, double stopPrice, int quantity,
			int filled, double averageFillPrice, OrderState orderState, DateTime time, ErrorCode error, string nativeError)
		{
			if (order.Name == SIG_L1) oL1 = order;
			else if (order.Name == SIG_L2) oL2 = order;
		}

		protected override void OnExecutionUpdate(Execution execution, string executionId, double price, int quantity,
			MarketPosition marketPosition, string orderId, DateTime time)
		{
			Order o = execution.Order;
			if (o == null) return;

			bool isEntry = o.Name == SIG_L1 || o.Name == SIG_L2 || o.Name.StartsWith(SIG_ADD);

			if (isEntry)
			{
				entryPx[o.Name] = o.AverageFillPrice;
				openSignals.Add(o.Name);

				// El grupo se consume al activarse la primera orden
				if (fibActive && !groupConsumed)
				{
					groupConsumed = true;
					groupsToday++;
					Dbg(string.Format("{0} Grupo consumido ({1}/{2}).", time, groupsToday, MaxGroupsPerDay));
				}

				// Agregado a mercado: desplazar stop y objetivo según el precio real de llenado
				if (o.Name.StartsWith(SIG_ADD) && o.OrderState == OrderState.Filled
					&& plannedEntry.ContainsKey(o.Name) && stopPx.ContainsKey(o.Name) && targetPx.ContainsKey(o.Name))
				{
					double delta = o.AverageFillPrice - plannedEntry[o.Name];
					if (delta != 0)
					{
						stopPx[o.Name]   = Round(stopPx[o.Name] + delta);
						targetPx[o.Name] = Round(targetPx[o.Name] + delta);
						SetStopLoss(o.Name, CalculationMode.Price, stopPx[o.Name], false);
						SetProfitTarget(o.Name, CalculationMode.Price, targetPx[o.Name]);
					}
				}
				return;
			}

			// Salidas
			string fromSig = o.FromEntrySignal;

			// v2: acumular pérdidas realizadas del grupo (por ejecución, cubre llenados parciales)
			if (fibActive && !string.IsNullOrEmpty(fromSig) && entryPx.ContainsKey(fromSig))
			{
				double pnl = (price - entryPx[fromSig]) * fibDir * quantity * Instrument.MasterInstrument.PointValue;
				if (pnl < 0) groupRealizedLoss += -pnl;
			}

			// Resultado de la operación: se acumula por ejecución y se evalúa al llenarse la salida completa
			if (!string.IsNullOrEmpty(fromSig) && entryPx.ContainsKey(fromSig))
			{
				double p = (price - entryPx[fromSig]) * fibDir * quantity * Instrument.MasterInstrument.PointValue;
				exitPnl[fromSig] = (exitPnl.ContainsKey(fromSig) ? exitPnl[fromSig] : 0) + p;
			}

			if (o.OrderState != OrderState.Filled) return;

			if (!string.IsNullOrEmpty(fromSig) && exitPnl.ContainsKey(fromSig))
			{
				double tradePnl = exitPnl[fromSig];
				exitPnl.Remove(fromSig);
				if (tradePnl < 0 && !lossLockToday)
				{
					lossLockToday = true;
					// Si hay un Fibonacci sin llenar (grupo nuevo), se cancela
					if (StopGroupsAfterLoss && fibActive && !groupConsumed)
					{
						CancelPendingEntries();
						ResetFib();
					}
					Dbg(string.Format("{0} {1} cerró con pérdida (${2:0.00}). No se abren más grupos hoy.", time, fromSig, tradePnl));
				}
			}
			if (!string.IsNullOrEmpty(fromSig)) openSignals.Remove(fromSig);

			// Regla cruzada: el nivel 1 llega a objetivo antes de activarse el nivel 2 -> cancelar el nivel 2
			if (o.Name == "Profit target" && fromSig == SIG_L1 && IsWorking(oL2))
			{
				CancelOrder(oL2);
				Dbg(string.Format("{0} Nivel 1 en objetivo: se cancela el nivel 2 pendiente.", time));
			}
			// Si el nivel 1 toca stop, el nivel 2 sigue activo (no se hace nada).
		}
		#endregion

		#region Licencia y configuración remota
		// Abre la ventana de login (bloquea el arranque hasta que el usuario entra o la cierra),
		// carga los parámetros que entrega el servidor y fija el vencimiento de la membresía.
		private void AuthenticateAndLoadConfig()
		{
			authorized = false;
			FibV7LoginResult result = null;

			try
			{
				System.Windows.Application app = System.Windows.Application.Current;
				if (app == null)
				{
					Log("No se pudo abrir la ventana de login.", LogLevel.Error);
					return;
				}
				Action show = delegate
				{
					FibV7LoginWindow win = new FibV7LoginWindow(BotId, LoginUrl);
					win.ShowDialog();
					result = win.Result;
				};
				if (app.Dispatcher.CheckAccess()) show();
				else app.Dispatcher.Invoke(show);
			}
			catch (Exception ex)
			{
				Log("Error en el inicio de sesión: " + ex.Message, LogLevel.Error);
				return;
			}

			if (result == null || !result.Success)
			{
				Log("Inicio de sesión cancelado o fallido: el bot no operará.", LogLevel.Warning);
				return;
			}

			ApplyConfig(result.Config);
			authEmail    = result.Email;
			authPassword = result.Password;
			SyncLicense(result.ExpiresUtc, result.ServerUtc);
			authorized = true;

			int mins = Math.Max(1, RevalidateMinutes);
			revalTimer = new System.Threading.Timer(delegate { Revalidate(); }, null, TimeSpan.FromMinutes(mins), TimeSpan.FromMinutes(mins));
			Print(string.Format("Sesión iniciada. Membresía activa hasta {0:yyyy-MM-dd HH:mm} (hora local).", result.ExpiresUtc.ToLocalTime()));
		}

		private void ApplyConfig(FibV7BotConfig c)
		{
			EntriesPerDirection          = c.EntriesPerDirection;
			IsExitOnSessionCloseStrategy = c.IsExitOnSessionCloseStrategy;
			IsFillLimitOnTouch           = c.IsFillLimitOnTouch;
			TraceOrders                  = c.TraceOrders;
			BarsRequiredToTrade          = c.BarsRequiredToTrade;
			ExitOnSessionCloseSeconds    = c.ExitOnSessionCloseSeconds;

			FibLevel1           = c.FibLevel1;
			FibLevel2           = c.FibLevel2;
			StopOffsetPoints    = c.StopOffsetPoints;
			RatioRB             = c.RatioRB;
			ProfitTargetUSD     = c.ProfitTargetUSD;
			MaxRiskUSD          = c.MaxRiskUSD;
			MaxContracts        = c.MaxContracts;
			MaxTotalContracts   = c.MaxTotalContracts;
			MaxAddsPerGroup     = c.MaxAddsPerGroup;
			MaxGroupsPerDay     = c.MaxGroupsPerDay;
			StructLookback1H    = c.StructLookback1H;
			SwingLookback15m    = c.SwingLookback15m;
			MinSwingTicks       = c.MinSwingTicks;
			EmaFast1mPeriod     = c.EmaFast1mPeriod;
			EmaSlow1mPeriod     = c.EmaSlow1mPeriod;
			StartTimeCT         = c.StartTimeCT;
			NoNewGroupsTimeCT   = c.NoNewGroupsTimeCT;
			CancelPendingTimeCT = c.CancelPendingTimeCT;
			FlattenTimeCT       = c.FlattenTimeCT;
			NoTradeStartCT      = c.NoTradeStartCT;
			NoTradeEndCT        = c.NoTradeEndCT;
			DrawSwingLines      = c.DrawSwingLines;
			DrawTradeLines      = c.DrawTradeLines;
			DrawTrendLabel      = c.DrawTrendLabel;
			StopGroupsAfterLoss = c.StopGroupsAfterLoss;
		}

		// Guarda el vencimiento y la hora del servidor. El "ahora" del servidor se extrapola con un
		// cronómetro, así que cambiar la hora del PC no sirve para alargar la membresía.
		private void SyncLicense(DateTime expiresUtc, DateTime serverUtc)
		{
			lock (licLock)
			{
				licExpiresUtc = expiresUtc;
				licServerUtc  = serverUtc;
				licWatch      = System.Diagnostics.Stopwatch.StartNew();
			}
		}

		// Solo se pueden colocar órdenes si hay sesión y el vencimiento es posterior a la hora del servidor
		private bool CanTrade()
		{
			if (!authorized) return false;
			lock (licLock)
			{
				return licWatch != null && licServerUtc + licWatch.Elapsed < licExpiresUtc;
			}
		}

		private string LicenseLine()
		{
			if (!CanTrade()) return "Membresía: EXPIRADA — sin nuevas órdenes";
			DateTime exp;
			lock (licLock) { exp = licExpiresUtc; }
			return "Membresía activa hasta " + exp.ToLocalTime().ToString("yyyy-MM-dd HH:mm");
		}

		// Revalida en segundo plano. Si el servidor deniega el acceso se bloquea el bot;
		// si solo falla la red se conserva el último estado conocido (el vencimiento sigue corriendo).
		private void Revalidate()
		{
			try
			{
				if (!authorized || authPassword == null) return;
				FibV7LoginResult r = FibV7Api.Login(LoginUrl, authEmail, authPassword, BotId);
				if (r.Success)
				{
					SyncLicense(r.ExpiresUtc, r.ServerUtc);
				}
				else if (r.Denied)
				{
					lock (licLock) { licExpiresUtc = DateTime.MinValue; }
					Print("Acceso revocado por el servidor: " + r.Message);
				}
			}
			catch (Exception) { }
		}

		private void StopRevalidation()
		{
			if (revalTimer != null) { revalTimer.Dispose(); revalTimer = null; }
			authPassword = null;
		}
		#endregion

		#region Utilidades
		// Registro de depuración: solo escribe en la ventana Output si el servidor activa TraceOrders
		private void Dbg(string msg)
		{
			if (TraceOrders) Print(msg);
		}

		private void CancelPendingEntries()
		{
			if (IsWorking(oL1)) CancelOrder(oL1);
			if (IsWorking(oL2)) CancelOrder(oL2);
		}

		private void Flatten()
		{
			if (Position.MarketPosition == MarketPosition.Long)       ExitLong();
			else if (Position.MarketPosition == MarketPosition.Short) ExitShort();
		}

		private void ResetFib()
		{
			fibActive     = false;
			fibDead       = false;
			groupConsumed = false;
			oL1 = oL2 = null;
			// Las líneas de máximo/mínimo NO se borran: quedan en la gráfica como historial de cada setup
			RemoveDrawObject("FibL1");
			RemoveDrawObject("FibL2");
		}

		private void DrawFib()
		{
			if (!fibActive) return;
			Draw.HorizontalLine(this, "FibL1",     lvl1,  Brushes.Gold);
			Draw.HorizontalLine(this, "FibL2",     lvl2,  Brushes.DodgerBlue);
			DrawSwing(Time[0]);   // alarga las líneas del swing hasta la vela actual
			DrawTrades(Time[0]);  // alarga / mueve las líneas de TP y SL
		}

		// Líneas del máximo y el mínimo del swing, desde la vela donde se formó cada uno hasta endTime.
		// Cada Fibonacci usa tags propios (FibMax_N / FibMin_N), así que quedan en la gráfica al terminar.
		private void DrawSwing(DateTime endTime)
		{
			if (!DrawSwingLines || fibId == 0) return;

			double   hi     = fibDir == 1 ? extreme : origin;
			double   lo     = fibDir == 1 ? origin  : extreme;
			DateTime hiTime = fibDir == 1 ? extremeTime : originTime;
			DateTime loTime = fibDir == 1 ? originTime  : extremeTime;
			string   id     = fibId.ToString();

			Draw.Line(this, "FibMax_" + id, false, hiTime, hi, endTime, hi, Brushes.LimeGreen, DashStyleHelper.Solid, 2);
			Draw.Line(this, "FibMin_" + id, false, loTime, lo, endTime, lo, Brushes.Red,       DashStyleHelper.Solid, 2);
			Draw.Text(this, "FibMaxTxt_" + id, false, "Máx " + hi.ToString("0.00"), hiTime, hi, 10,
				Brushes.LimeGreen, new SimpleFont("Arial", 10), TextAlignment.Left, Brushes.Transparent, Brushes.Transparent, 0);
			Draw.Text(this, "FibMinTxt_" + id, false, "Mín " + lo.ToString("0.00"), loTime, lo, -10,
				Brushes.Red, new SimpleFont("Arial", 10), TextAlignment.Left, Brushes.Transparent, Brushes.Transparent, 0);

			// Dirección del setup, junto al extremo del swing
			bool   up    = fibDir == 1;
			string label = string.Format("Fib #{0}  {1}", id, up ? "▲ ALCISTA (compra)" : "▼ BAJISTA (venta)");
			Draw.Text(this, "FibDirTxt_" + id, false, label, extremeTime, extreme, up ? 25 : -25,
				up ? Brushes.LimeGreen : Brushes.Red, new SimpleFont("Arial", 11) { Bold = true },
				TextAlignment.Left, Brushes.Transparent, Brushes.Transparent, 0);
		}

		// Líneas punteadas de profit target (verde) y stop loss (naranja) de cada entrada del grupo.
		// Se mueven cuando el bot cambia el stop o el objetivo, y dejan de alargarse cuando la
		// operación se cierra o la orden se cancela. Quedan en la gráfica como historial.
		private void DrawTrades(DateTime endTime)
		{
			if (!DrawTradeLines || fibId == 0) return;
			string id = fibId.ToString();

			foreach (string sig in planStart.Keys.ToList())
			{
				if (!IsSigLive(sig, endTime)) continue;
				if (!targetPx.ContainsKey(sig) || !stopPx.ContainsKey(sig)) continue;

				DateTime start = planStart[sig];
				double   tp    = targetPx[sig];
				double   sl    = stopPx[sig];
				string   name  = SigLabel(sig);
				string   tag   = sig + "_" + id;

				Draw.Line(this, "TP_" + tag, false, start, tp, endTime, tp, Brushes.Lime,      DashStyleHelper.Dash, 1);
				Draw.Line(this, "SL_" + tag, false, start, sl, endTime, sl, Brushes.OrangeRed, DashStyleHelper.Dash, 1);

				Draw.Text(this, "TPTxt_" + tag, false, string.Format("TP {0}  {1:0.00}", name, tp), endTime, tp, 8,
					Brushes.Lime, new SimpleFont("Arial", 9), TextAlignment.Right, Brushes.Transparent, Brushes.Transparent, 0);
				Draw.Text(this, "SLTxt_" + tag, false, string.Format("SL {0}  {1:0.00}", name, sl), endTime, sl, -8,
					Brushes.OrangeRed, new SimpleFont("Arial", 9), TextAlignment.Right, Brushes.Transparent, Brushes.Transparent, 0);
			}
		}

		// Una entrada está "viva" si tiene posición abierta o su orden límite sigue pendiente
		private bool IsSigLive(string sig, DateTime now)
		{
			if (openSignals.Contains(sig)) return true;
			if (sig == SIG_L1) return IsWorking(oL1);
			if (sig == SIG_L2) return IsWorking(oL2);
			// Agregado a mercado recién enviado (aún sin confirmar llenado)
			return planStart.ContainsKey(sig) && planStart[sig] == now;
		}

		private string SigLabel(string sig)
		{
			if (sig == SIG_L1) return FibLevel1.ToString("0.###", CultureInfo.InvariantCulture);
			if (sig == SIG_L2) return FibLevel2.ToString("0.###", CultureInfo.InvariantCulture);
			return "Agregado";
		}

		// Texto fijo arriba a la izquierda con la tendencia actual de 1H
		private void DrawTrendStatus()
		{
			if (!DrawTrendLabel) return;

			string text;
			Brush  color;
			if (direction == 1)       { text = "Tendencia 1H: ▲ ALCISTA — solo compras"; color = Brushes.LimeGreen; }
			else if (direction == -1) { text = "Tendencia 1H: ▼ BAJISTA — solo ventas";  color = Brushes.Red; }
			else                      { text = "Tendencia 1H: sin dirección — esperando ruptura"; color = Brushes.Gray; }

			string ema = emaBull ? "precio sobre EMA 50/100" : emaBear ? "precio bajo EMA 50/100" : "precio entre EMA 50/100";
			string day = string.Format("Grupos hoy: {0}/{1}", groupsToday, MaxGroupsPerDay);
			if (StopGroupsAfterLoss && lossLockToday) day += " — BLOQUEADO por pérdida";
			DateTime nowCT = ToCT(Time[0]);
			if (InNoTradeWindow(nowCT.Hour * 100 + nowCT.Minute))
				day += string.Format(" — horario sin operar ({0:0000}-{1:0000} CT)", NoTradeStartCT, NoTradeEndCT);
			Draw.TextFixed(this, "TrendStatus", text + "\n" + ema + "\n" + day + "\n" + LicenseLine(), TextPosition.TopLeft,
				color, new SimpleFont("Arial", 12) { Bold = true }, Brushes.Transparent, Brushes.Black, 40);
		}

		// Marca en la gráfica la vela donde cambia la tendencia (ruptura de estructura de 1H)
		private void DrawTrendChange(int newDir)
		{
			if (!DrawTrendLabel || newDir == 0) return;
			bool up = newDir == 1;
			string tag = "TrendChg_" + Time[0].Ticks;
			if (up) Draw.ArrowUp(this, tag, false, Time[0], Low[0] - 4 * TickSize, Brushes.LimeGreen);
			else    Draw.ArrowDown(this, tag, false, Time[0], High[0] + 4 * TickSize, Brushes.Red);
			Draw.Text(this, tag + "_txt", false, up ? "Cambio a ALCISTA" : "Cambio a BAJISTA", Time[0],
				up ? Low[0] - 4 * TickSize : High[0] + 4 * TickSize, up ? -20 : 20,
				up ? Brushes.LimeGreen : Brushes.Red, new SimpleFont("Arial", 9), TextAlignment.Center,
				Brushes.Transparent, Brushes.Transparent, 0);
		}

		// Contratos necesarios para ganar ProfitTargetUSD entre la entrada y el objetivo
		private int QtyForProfit(double entry, double tgt)
		{
			double perContract = Math.Abs(tgt - entry) * Instrument.MasterInstrument.PointValue;
			if (perContract <= 0) return 1;
			int qty = (int)Math.Floor(ProfitTargetUSD / perContract);
			return Math.Max(1, Math.Min(MaxContracts, qty));
		}

		// Stop para perder como máximo riskUSD con qty contratos.
		// Si ni 1 tick cabe en el riesgo, se reducen los contratos.
		private double StopForRisk(double entry, ref int qty, double riskUSD)
		{
			double tickValue = Instrument.MasterInstrument.PointValue * TickSize;
			int ticks = (int)Math.Floor(riskUSD / (qty * tickValue));
			if (ticks < 1)
			{
				qty   = Math.Max(1, (int)Math.Floor(riskUSD / tickValue));
				ticks = 1;
			}
			return Round(entry - fibDir * ticks * TickSize);
		}

		// Igual que StopForRisk pero sin cambiar contratos (operación ya colocada)
		private double StopForRiskFixedQty(double entry, int qty, double riskUSD)
		{
			double tickValue = Instrument.MasterInstrument.PointValue * TickSize;
			int ticks = Math.Max(1, (int)Math.Floor(riskUSD / (qty * tickValue)));
			return Round(entry - fibDir * ticks * TickSize);
		}

		private static bool IsWorking(Order o)
		{
			return o != null && !Order.IsTerminalState(o.OrderState);
		}

		private double Round(double price)
		{
			return Instrument.MasterInstrument.RoundToTickSize(price);
		}

		private DateTime ToCT(DateTime t)
		{
			return TimeZoneInfo.ConvertTime(t, Core.Globals.GeneralOptions.TimeZoneInfo, ctZone);
		}

		private int ToHHMM(DateTime t)
		{
			DateTime ct = ToCT(t);
			return ct.Hour * 100 + ct.Minute;
		}

		// Ventana desde 'from' hasta el cierre diario de las 17:00 CT
		private static bool InWindow(int hhmm, int from)
		{
			return hhmm >= from && hhmm < 1700;
		}

		private bool CanOpenGroup(int hhmm)
		{
			return hhmm >= StartTimeCT && hhmm < NoNewGroupsTimeCT && !InNoTradeWindow(hhmm);
		}

		// Horario sin operar: desde NoTradeStartCT (incluido) hasta NoTradeEndCT (excluido).
		// Si el inicio es mayor que el fin, la ventana cruza la medianoche (ej. 2200 a 0200).
		// Si inicio = fin, no hay horario bloqueado.
		private bool InNoTradeWindow(int hhmm)
		{
			if (NoTradeStartCT == NoTradeEndCT) return false;
			if (NoTradeStartCT < NoTradeEndCT)
				return hhmm >= NoTradeStartCT && hhmm < NoTradeEndCT;
			return hhmm >= NoTradeStartCT || hhmm < NoTradeEndCT;
		}
		#endregion

		#region Propiedades
		// Valores entregados por el servidor tras el login. Ocultas en la interfaz y fuera del XML del workspace.
		[Browsable(false)]
		[XmlIgnore]
		public double FibLevel1 { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public double FibLevel2 { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int SwingLookback15m { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int MinSwingTicks { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public double StopOffsetPoints { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public double RatioRB { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public double ProfitTargetUSD { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public double MaxRiskUSD { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int MaxContracts { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int MaxTotalContracts { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int MaxAddsPerGroup { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int MaxGroupsPerDay { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public bool StopGroupsAfterLoss { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int StructLookback1H { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int EmaFast1mPeriod { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int EmaSlow1mPeriod { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int StartTimeCT { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int NoNewGroupsTimeCT { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int CancelPendingTimeCT { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int FlattenTimeCT { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int NoTradeStartCT { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public int NoTradeEndCT { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public bool DrawSwingLines { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public bool DrawTradeLines { get; set; }

		[Browsable(false)]
		[XmlIgnore]
		public bool DrawTrendLabel { get; set; }
		#endregion
	}

	#region Cliente de login, configuración remota y ventana (clases de apoyo)
	// Resultado de una llamada de login al servidor.
	internal class FibV7LoginResult
	{
		public bool Success;
		public bool Denied;       // el servidor respondió que NO hay acceso (sin membresía, vencida, credenciales)
		public bool Transient;    // fallo de red / servidor / respuesta ilegible: no implica que se haya perdido el acceso
		public string Message;
		public string Email, Password;
		public FibV7BotConfig Config;
		public DateTime ExpiresUtc, ServerUtc;

		public static FibV7LoginResult Fail(string message, bool denied)
		{
			FibV7LoginResult r = new FibV7LoginResult();
			r.Message   = message;
			r.Denied    = denied;
			r.Transient = !denied;
			return r;
		}
	}

	// Parámetros del bot que entrega el servidor (ninguno vive en el código).
	internal class FibV7BotConfig
	{
		public int    EntriesPerDirection, BarsRequiredToTrade, ExitOnSessionCloseSeconds;
		public bool   IsExitOnSessionCloseStrategy, IsFillLimitOnTouch, TraceOrders;
		public double FibLevel1, FibLevel2, StopOffsetPoints, RatioRB, ProfitTargetUSD, MaxRiskUSD;
		public int    MaxContracts, MaxTotalContracts, MaxAddsPerGroup, MaxGroupsPerDay;
		public int    StructLookback1H, SwingLookback15m, MinSwingTicks, EmaFast1mPeriod, EmaSlow1mPeriod;
		public int    StartTimeCT, NoNewGroupsTimeCT, CancelPendingTimeCT, FlattenTimeCT, NoTradeStartCT, NoTradeEndCT;
		public bool   DrawSwingLines, DrawTradeLines, DrawTrendLabel, StopGroupsAfterLoss;

		private static void Check(bool ok, string name)
		{
			if (!ok) throw new FormatException("Valor fuera de rango en '" + name + "'.");
		}

		public static FibV7BotConfig Parse(Dictionary<string, object> d)
		{
			FibV7BotConfig c = new FibV7BotConfig();

			c.EntriesPerDirection            = FibV7Json.GetInt(d,  "EntriesPerDirection");
			c.IsExitOnSessionCloseStrategy   = FibV7Json.GetBool(d, "IsExitOnSessionCloseStrategy");
			c.IsFillLimitOnTouch             = FibV7Json.GetBool(d, "IsFillLimitOnTouch");
			c.TraceOrders                    = FibV7Json.GetBool(d, "TraceOrders");
			c.BarsRequiredToTrade            = FibV7Json.GetInt(d,  "BarsRequiredToTrade");
			c.ExitOnSessionCloseSeconds      = FibV7Json.GetInt(d,  "ExitOnSessionCloseSeconds");

			c.FibLevel1          = FibV7Json.GetDouble(d, "FibLevel1");
			c.FibLevel2          = FibV7Json.GetDouble(d, "FibLevel2");
			c.StopOffsetPoints   = FibV7Json.GetDouble(d, "StopOffsetPoints");
			c.RatioRB            = FibV7Json.GetDouble(d, "RatioRB");
			c.ProfitTargetUSD    = FibV7Json.GetDouble(d, "ProfitTargetUSD");
			c.MaxRiskUSD         = FibV7Json.GetDouble(d, "MaxRiskUSD");
			c.MaxContracts       = FibV7Json.GetInt(d,    "MaxContracts");
			c.MaxTotalContracts  = FibV7Json.GetInt(d,    "MaxTotalContracts");
			c.MaxAddsPerGroup    = FibV7Json.GetInt(d,    "MaxAddsPerGroup");
			c.MaxGroupsPerDay    = FibV7Json.GetInt(d,    "MaxGroupsPerDay");
			c.StructLookback1H   = FibV7Json.GetInt(d,    "StructLookback1H");
			c.SwingLookback15m   = FibV7Json.GetInt(d,    "SwingLookback15m");
			c.MinSwingTicks      = FibV7Json.GetInt(d,    "MinSwingTicks");
			c.EmaFast1mPeriod    = FibV7Json.GetInt(d,    "EmaFast1mPeriod");
			c.EmaSlow1mPeriod    = FibV7Json.GetInt(d,    "EmaSlow1mPeriod");
			c.StartTimeCT        = FibV7Json.GetInt(d,    "StartTimeCT");
			c.NoNewGroupsTimeCT  = FibV7Json.GetInt(d,    "NoNewGroupsTimeCT");
			c.CancelPendingTimeCT = FibV7Json.GetInt(d,   "CancelPendingTimeCT");
			c.FlattenTimeCT      = FibV7Json.GetInt(d,    "FlattenTimeCT");
			c.NoTradeStartCT     = FibV7Json.GetInt(d,    "NoTradeStartCT");
			c.NoTradeEndCT       = FibV7Json.GetInt(d,    "NoTradeEndCT");
			c.DrawSwingLines     = FibV7Json.GetBool(d,   "DrawSwingLines");
			c.DrawTradeLines     = FibV7Json.GetBool(d,   "DrawTradeLines");
			c.DrawTrendLabel     = FibV7Json.GetBool(d,   "DrawTrendLabel");
			c.StopGroupsAfterLoss = FibV7Json.GetBool(d,  "StopGroupsAfterLoss");

			// Mismos rangos que tenían las propiedades originales
			Check(c.EntriesPerDirection >= 1,                         "EntriesPerDirection");
			Check(c.BarsRequiredToTrade >= 0,                         "BarsRequiredToTrade");
			Check(c.ExitOnSessionCloseSeconds >= 0,                   "ExitOnSessionCloseSeconds");
			Check(c.FibLevel1 > 0.0 && c.FibLevel1 <= 1.0,            "FibLevel1");
			Check(c.FibLevel2 > 0.0 && c.FibLevel2 <= 1.0,            "FibLevel2");
			Check(c.SwingLookback15m >= 1 && c.SwingLookback15m <= 200, "SwingLookback15m");
			Check(c.MinSwingTicks >= 1 && c.MinSwingTicks <= 1000,    "MinSwingTicks");
			Check(c.StopOffsetPoints >= 0.0 && c.StopOffsetPoints <= 100.0, "StopOffsetPoints");
			Check(c.RatioRB >= 0.1 && c.RatioRB <= 100.0,             "RatioRB");
			Check(c.ProfitTargetUSD >= 1.0,                           "ProfitTargetUSD");
			Check(c.MaxRiskUSD >= 1.0,                                "MaxRiskUSD");
			Check(c.MaxContracts >= 1 && c.MaxContracts <= 1000,      "MaxContracts");
			Check(c.MaxTotalContracts >= 2 && c.MaxTotalContracts <= 1000, "MaxTotalContracts");
			Check(c.MaxAddsPerGroup >= 0 && c.MaxAddsPerGroup <= 10,  "MaxAddsPerGroup");
			Check(c.MaxGroupsPerDay >= 1 && c.MaxGroupsPerDay <= 10,  "MaxGroupsPerDay");
			Check(c.StructLookback1H >= 2 && c.StructLookback1H <= 100, "StructLookback1H");
			Check(c.EmaFast1mPeriod >= 1 && c.EmaFast1mPeriod <= 200, "EmaFast1mPeriod");
			Check(c.EmaSlow1mPeriod >= 1 && c.EmaSlow1mPeriod <= 200, "EmaSlow1mPeriod");
			Check(c.StartTimeCT >= 0 && c.StartTimeCT <= 2359,        "StartTimeCT");
			Check(c.NoNewGroupsTimeCT >= 0 && c.NoNewGroupsTimeCT <= 2359, "NoNewGroupsTimeCT");
			Check(c.CancelPendingTimeCT >= 0 && c.CancelPendingTimeCT <= 2359, "CancelPendingTimeCT");
			Check(c.FlattenTimeCT >= 0 && c.FlattenTimeCT <= 2359,    "FlattenTimeCT");
			Check(c.NoTradeStartCT >= 0 && c.NoTradeStartCT <= 2359,  "NoTradeStartCT");
			Check(c.NoTradeEndCT >= 0 && c.NoTradeEndCT <= 2359,      "NoTradeEndCT");
			return c;
		}
	}

	// Llamada HTTP de login. Sin dependencias externas (solo .NET).
	internal static class FibV7Api
	{
		public static FibV7LoginResult Login(string url, string email, string password, string botId)
		{
			string body = "";
			int    status = 0;
			string dateHeader = null;

			try
			{
				ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;

				HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
				req.Method           = "POST";
				req.ContentType      = "application/json";
				req.Accept           = "application/json";
				req.Timeout          = 15000;
				req.ReadWriteTimeout = 15000;

				string payload = "{\"email\":" + Quote(email) + ",\"password\":" + Quote(password) + ",\"botId\":" + Quote(botId) + "}";
				byte[] data = Encoding.UTF8.GetBytes(payload);
				req.ContentLength = data.Length;
				using (Stream s = req.GetRequestStream())
					s.Write(data, 0, data.Length);

				HttpWebResponse resp = null;
				try
				{
					resp = (HttpWebResponse)req.GetResponse();
				}
				catch (WebException wex)
				{
					resp = wex.Response as HttpWebResponse;   // 4xx / 5xx también traen cuerpo
					if (resp == null)
						return FibV7LoginResult.Fail("No se pudo conectar con el servidor. Revisa tu conexión.", false);
				}

				using (resp)
				{
					status     = (int)resp.StatusCode;
					dateHeader = resp.Headers[HttpResponseHeader.Date];
					using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
						body = sr.ReadToEnd();
				}
			}
			catch (Exception ex)
			{
				return FibV7LoginResult.Fail("Error de conexión: " + ex.Message, false);
			}

			Dictionary<string, object> root = null;
			try { root = FibV7Json.Parse(body) as Dictionary<string, object>; }
			catch (Exception) { root = null; }
			if (root == null)
				return FibV7LoginResult.Fail("Respuesta inválida del servidor (HTTP " + status + ").", false);

			string message = FibV7Json.GetStringOrNull(root, "message");
			Dictionary<string, object> b = FibV7Json.GetObjectOrNull(root, "body");

			bool login = false;
			if (b != null)
			{
				object lv;
				if (b.TryGetValue("login", out lv) && lv is bool) login = (bool)lv;
			}

			if (!login)
			{
				bool denied = status >= 400 && status < 500;   // 4xx = el servidor rechazó el acceso
				if (string.IsNullOrEmpty(message)) message = "No se pudo validar el acceso a este bot.";
				return FibV7LoginResult.Fail(message, denied);
			}

			try
			{
				Dictionary<string, object> bot = FibV7Json.GetObjectOrNull(b, "bot");
				Dictionary<string, object> mem = FibV7Json.GetObjectOrNull(b, "membership");
				if (bot == null) throw new FormatException("Falta 'bot'.");
				if (mem == null) throw new FormatException("Falta 'membership'.");

				// El servidor debe devolver el mismo bot que se pidió
				object idv;
				string gotId = bot.TryGetValue("id", out idv) && idv != null
					? (idv is double ? ((double)idv).ToString(CultureInfo.InvariantCulture) : idv.ToString())
					: null;
				if (gotId != botId) throw new FormatException("El servidor devolvió un bot distinto al solicitado.");

				string exp = FibV7Json.GetStringOrNull(mem, "expiresAt");
				if (string.IsNullOrEmpty(exp)) throw new FormatException("Falta 'expiresAt'.");
				DateTime expiresUtc = DateTime.Parse(exp, CultureInfo.InvariantCulture,
					DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal);

				// Hora del SERVIDOR: cabecera HTTP "Date" de la misma respuesta
				DateTime serverUtc;
				if (string.IsNullOrEmpty(dateHeader) || !DateTime.TryParse(dateHeader, CultureInfo.InvariantCulture,
					DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out serverUtc))
					serverUtc = DateTime.UtcNow;   // respaldo si el servidor no envía la cabecera

				FibV7LoginResult ok = new FibV7LoginResult();
				ok.Success    = true;
				ok.Message    = message;
				ok.Config     = FibV7BotConfig.Parse(bot);
				ok.ExpiresUtc = expiresUtc;
				ok.ServerUtc  = serverUtc;
				return ok;
			}
			catch (Exception ex)
			{
				return FibV7LoginResult.Fail("Respuesta del servidor incompleta o inválida: " + ex.Message, false);
			}
		}

		private static string Quote(string s)
		{
			if (s == null) s = "";
			StringBuilder sb = new StringBuilder("\"");
			foreach (char ch in s)
			{
				switch (ch)
				{
					case '"':  sb.Append("\\\""); break;
					case '\\': sb.Append("\\\\"); break;
					case '\n': sb.Append("\\n");  break;
					case '\r': sb.Append("\\r");  break;
					case '\t': sb.Append("\\t");  break;
					default:
						if (ch < ' ') sb.Append("\\u").Append(((int)ch).ToString("x4"));
						else sb.Append(ch);
						break;
				}
			}
			return sb.Append('"').ToString();
		}
	}

	// Lector JSON mínimo (objetos, listas, textos, números, booleanos y null).
	internal static class FibV7Json
	{
		public static object Parse(string s)
		{
			int i = 0;
			object v = ParseValue(s, ref i);
			SkipWs(s, ref i);
			if (i != s.Length) throw new FormatException("JSON inválido.");
			return v;
		}

		public static Dictionary<string, object> GetObjectOrNull(Dictionary<string, object> d, string key)
		{
			object v;
			return d != null && d.TryGetValue(key, out v) ? v as Dictionary<string, object> : null;
		}

		public static string GetStringOrNull(Dictionary<string, object> d, string key)
		{
			object v;
			return d != null && d.TryGetValue(key, out v) ? v as string : null;
		}

		private static object Need(Dictionary<string, object> d, string key)
		{
			object v;
			if (!d.TryGetValue(key, out v) || v == null)
				throw new FormatException("Falta el parámetro '" + key + "'.");
			return v;
		}

		public static double GetDouble(Dictionary<string, object> d, string key)
		{
			object v = Need(d, key);
			if (v is double) return (double)v;
			throw new FormatException("El parámetro '" + key + "' no es numérico.");
		}

		public static int GetInt(Dictionary<string, object> d, string key)
		{
			double x = GetDouble(d, key);
			if (x != Math.Floor(x) || x < int.MinValue || x > int.MaxValue)
				throw new FormatException("El parámetro '" + key + "' no es un entero.");
			return (int)x;
		}

		public static bool GetBool(Dictionary<string, object> d, string key)
		{
			object v = Need(d, key);
			if (v is bool) return (bool)v;
			throw new FormatException("El parámetro '" + key + "' no es booleano.");
		}

		private static void SkipWs(string s, ref int i)
		{
			while (i < s.Length && char.IsWhiteSpace(s[i])) i++;
		}

		private static bool Match(string s, ref int i, string lit)
		{
			if (string.CompareOrdinal(s, i, lit, 0, lit.Length) == 0) { i += lit.Length; return true; }
			return false;
		}

		private static object ParseValue(string s, ref int i)
		{
			SkipWs(s, ref i);
			if (i >= s.Length) throw new FormatException("JSON incompleto.");
			char c = s[i];
			if (c == '{') return ParseObject(s, ref i);
			if (c == '[') return ParseArray(s, ref i);
			if (c == '"') return ParseString(s, ref i);
			if (Match(s, ref i, "true"))  return true;
			if (Match(s, ref i, "false")) return false;
			if (Match(s, ref i, "null"))  return null;
			return ParseNumber(s, ref i);
		}

		private static Dictionary<string, object> ParseObject(string s, ref int i)
		{
			Dictionary<string, object> d = new Dictionary<string, object>();
			i++;   // {
			SkipWs(s, ref i);
			if (i < s.Length && s[i] == '}') { i++; return d; }
			while (true)
			{
				SkipWs(s, ref i);
				if (i >= s.Length || s[i] != '"') throw new FormatException("JSON inválido: se esperaba una clave.");
				string key = ParseString(s, ref i);
				SkipWs(s, ref i);
				if (i >= s.Length || s[i] != ':') throw new FormatException("JSON inválido: se esperaba ':'.");
				i++;
				d[key] = ParseValue(s, ref i);
				SkipWs(s, ref i);
				if (i >= s.Length) throw new FormatException("JSON incompleto.");
				if (s[i] == ',') { i++; continue; }
				if (s[i] == '}') { i++; return d; }
				throw new FormatException("JSON inválido en el objeto.");
			}
		}

		private static List<object> ParseArray(string s, ref int i)
		{
			List<object> l = new List<object>();
			i++;   // [
			SkipWs(s, ref i);
			if (i < s.Length && s[i] == ']') { i++; return l; }
			while (true)
			{
				l.Add(ParseValue(s, ref i));
				SkipWs(s, ref i);
				if (i >= s.Length) throw new FormatException("JSON incompleto.");
				if (s[i] == ',') { i++; continue; }
				if (s[i] == ']') { i++; return l; }
				throw new FormatException("JSON inválido en la lista.");
			}
		}

		private static string ParseString(string s, ref int i)
		{
			StringBuilder sb = new StringBuilder();
			i++;   // comilla inicial
			while (i < s.Length)
			{
				char c = s[i++];
				if (c == '"') return sb.ToString();
				if (c != '\\') { sb.Append(c); continue; }
				if (i >= s.Length) break;
				char e = s[i++];
				switch (e)
				{
					case 'n': sb.Append('\n'); break;
					case 't': sb.Append('\t'); break;
					case 'r': sb.Append('\r'); break;
					case 'b': sb.Append('\b'); break;
					case 'f': sb.Append('\f'); break;
					case 'u':
						if (i + 4 > s.Length) throw new FormatException("JSON inválido: secuencia \\u incompleta.");
						sb.Append((char)int.Parse(s.Substring(i, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture));
						i += 4;
						break;
					default: sb.Append(e); break;   // " \ /
				}
			}
			throw new FormatException("JSON incompleto: texto sin cerrar.");
		}

		private static double ParseNumber(string s, ref int i)
		{
			int start = i;
			while (i < s.Length && "+-0123456789.eE".IndexOf(s[i]) >= 0) i++;
			if (start == i) throw new FormatException("JSON inválido.");
			return double.Parse(s.Substring(start, i - start), NumberStyles.Float, CultureInfo.InvariantCulture);
		}
	}

	// Ventana de login: correo, contraseña y botón. La validación corre en segundo plano.
	internal class FibV7LoginWindow : System.Windows.Window
	{
		private readonly string botId, loginUrl;
		private System.Windows.Controls.TextBox      txtEmail;
		private System.Windows.Controls.PasswordBox  txtPass;
		private System.Windows.Controls.Button       btnLogin;
		private System.Windows.Controls.TextBlock    lblStatus;
		private bool busy;

		public FibV7LoginResult Result { get; private set; }

		public FibV7LoginWindow(string botId, string loginUrl)
		{
			this.botId    = botId;
			this.loginUrl = loginUrl;

			Title                 = "Iniciar sesión";
			Width                 = 340;
			SizeToContent         = System.Windows.SizeToContent.Height;
			ResizeMode            = System.Windows.ResizeMode.NoResize;
			WindowStartupLocation = System.Windows.WindowStartupLocation.CenterScreen;
			Topmost               = true;

			System.Windows.Controls.StackPanel panel = new System.Windows.Controls.StackPanel();
			panel.Margin = new System.Windows.Thickness(16);

			System.Windows.Controls.TextBlock head = new System.Windows.Controls.TextBlock();
			head.Text         = "Inicia sesión para activar el bot";
			head.FontSize     = 14;
			head.FontWeight   = System.Windows.FontWeights.Bold;
			head.Margin       = new System.Windows.Thickness(0, 0, 0, 12);
			panel.Children.Add(head);

			panel.Children.Add(MakeLabel("Correo"));
			txtEmail = new System.Windows.Controls.TextBox();
			txtEmail.Margin  = new System.Windows.Thickness(0, 2, 0, 8);
			txtEmail.Padding = new System.Windows.Thickness(4);
			panel.Children.Add(txtEmail);

			panel.Children.Add(MakeLabel("Contraseña"));
			txtPass = new System.Windows.Controls.PasswordBox();
			txtPass.Margin  = new System.Windows.Thickness(0, 2, 0, 12);
			txtPass.Padding = new System.Windows.Thickness(4);
			txtPass.KeyDown += delegate(object s, System.Windows.Input.KeyEventArgs e)
			{
				if (e.Key == System.Windows.Input.Key.Enter) DoLogin();
			};
			panel.Children.Add(txtPass);

			btnLogin = new System.Windows.Controls.Button();
			btnLogin.Content = "Iniciar sesión";
			btnLogin.Padding = new System.Windows.Thickness(8, 6, 8, 6);
			btnLogin.Click  += delegate { DoLogin(); };
			panel.Children.Add(btnLogin);

			lblStatus = new System.Windows.Controls.TextBlock();
			lblStatus.Margin       = new System.Windows.Thickness(0, 10, 0, 0);
			lblStatus.TextWrapping = System.Windows.TextWrapping.Wrap;
			panel.Children.Add(lblStatus);

			Content = panel;

			Loaded  += delegate { txtEmail.Focus(); };
			Closing += delegate(object s, System.ComponentModel.CancelEventArgs e) { if (busy) e.Cancel = true; };
		}

		private static System.Windows.Controls.TextBlock MakeLabel(string text)
		{
			System.Windows.Controls.TextBlock t = new System.Windows.Controls.TextBlock();
			t.Text = text;
			return t;
		}

		private void SetStatus(string text, bool error)
		{
			lblStatus.Text       = text;
			lblStatus.Foreground = error ? Brushes.Firebrick : Brushes.DimGray;
		}

		private void SetBusy(bool value)
		{
			busy = value;
			btnLogin.IsEnabled = !value;
			txtEmail.IsEnabled = !value;
			txtPass.IsEnabled  = !value;
		}

		private void DoLogin()
		{
			if (busy) return;

			string email = txtEmail.Text.Trim();
			string pass  = txtPass.Password;
			if (email.Length == 0 || pass.Length == 0)
			{
				SetStatus("Ingresa tu correo y tu contraseña.", true);
				return;
			}

			SetBusy(true);
			SetStatus("Validando acceso...", false);

			string url = loginUrl, id = botId;
			Task.Run(delegate
			{
				FibV7LoginResult r;
				try { r = FibV7Api.Login(url, email, pass, id); }
				catch (Exception ex) { r = FibV7LoginResult.Fail("Error inesperado: " + ex.Message, false); }

				Dispatcher.BeginInvoke(new Action(delegate
				{
					SetBusy(false);
					if (r.Success)
					{
						r.Email    = email;
						r.Password = pass;
						Result     = r;
						DialogResult = true;   // cierra la ventana
					}
					else
					{
						SetStatus(r.Message, true);
						txtPass.Clear();
						txtPass.Focus();
					}
				}));
			});
		}
	}
	#endregion
}
