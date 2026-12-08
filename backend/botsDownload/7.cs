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

// FibMTFBot — Estrategia multitemporal (1H contexto / 15m Fibonacci / 1m agregados)
// Aplicar a un gráfico de 1 MINUTO (serie principal). Las series de 15m y 60m se añaden solas.
// Todos los horarios se expresan en hora Central (CT), sin importar la zona horaria del PC.

namespace NinjaTrader.NinjaScript.Strategies
{
	public class FibMTFBot : Strategy
	{
		// Índices de series
		private const int BIP_1M  = 0;
		private const int BIP_15M = 1;
		private const int BIP_1H  = 2;

		private const string SIG_758 = "F758";
		private const string SIG_886 = "F886";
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
		private double   lvl758, lvl886, stop758, stop886, tgt758, tgt886;
		private Order    o758, o886;
		private int      addsCount;
		private int      qty758, qty886;

		private readonly Dictionary<string, double> entryPx      = new Dictionary<string, double>(); // precio real de llenado
		private readonly Dictionary<string, double> plannedEntry = new Dictionary<string, double>(); // precio previsto de entrada
		private readonly Dictionary<string, double> stopPx       = new Dictionary<string, double>();
		private readonly Dictionary<string, double> targetPx     = new Dictionary<string, double>();
		private readonly Dictionary<string, int>    qtyBySig     = new Dictionary<string, int>();
		private readonly HashSet<string> openSignals = new HashSet<string>();

		// Control diario
		private DateTime     tradingDay = DateTime.MinValue;
		private int          groupsToday;
		private bool         cutNoNewDone, cutCancelDone, cutFlattenDone;
		private TimeZoneInfo ctZone;

		protected override void OnStateChange()
		{
			if (State == State.SetDefaults)
			{
				Description                  = "Fibonacci 0.758/0.886 multitemporal con reglas de fondeo (Topstep).";
				Name                         = "FibMTFBot";
				Calculate                    = Calculate.OnBarClose;
				EntriesPerDirection          = 1;
				EntryHandling                = EntryHandling.UniqueEntries;
				IsExitOnSessionCloseStrategy = true;
				ExitOnSessionCloseSeconds    = 30;
				IsFillLimitOnTouch           = false;
				OrderFillResolution          = OrderFillResolution.Standard;
				StartBehavior                = StartBehavior.WaitUntilFlat;
				TimeInForce                  = TimeInForce.Gtc;
				TraceOrders                  = false;
				RealtimeErrorHandling        = RealtimeErrorHandling.StopCancelClose;
				BarsRequiredToTrade          = 20;
				IsInstantiatedOnEachOptimizationIteration = true;

				FibLevel1         = 0.758;
				FibLevel2         = 0.886;
				StopOffsetPoints  = 2.0;
				RatioRB           = 1.40;
				ProfitTargetUSD   = 200;
				MaxRiskUSD        = 100;
				MaxContracts      = 50;
				MaxAddsPerGroup   = 1;
				MaxGroupsPerDay   = 2;
				StructLookback1H  = 10;
				SwingLookback15m  = 20;
				MinSwingTicks     = 16;
				EmaFast1mPeriod   = 9;
				EmaSlow1mPeriod   = 21;
				StartTimeCT       = 830;
				NoNewGroupsTimeCT = 1408;
				CancelPendingTimeCT = 1508;
				FlattenTimeCT     = 1510;
			}
			else if (State == State.Configure)
			{
				AddDataSeries(BarsPeriodType.Minute, 15);
				AddDataSeries(BarsPeriodType.Minute, 60);
			}
			else if (State == State.DataLoaded)
			{
				ema50H    = EMA(BarsArray[BIP_1H], 50);
				ema100H   = EMA(BarsArray[BIP_1H], 100);
				emaFast1m = EMA(BarsArray[BIP_1M], EmaFast1mPeriod);
				emaSlow1m = EMA(BarsArray[BIP_1M], EmaSlow1mPeriod);
				ctZone    = TimeZoneInfo.FindSystemTimeZoneById("Central Standard Time");
			}
		}

		protected override void OnBarUpdate()
		{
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
			if (old == 0 || !fibActive) return;

			// El Fibonacci pertenece al contexto anterior: no se abren más entradas
			CancelPendingEntries();

			if (!groupConsumed)
			{
				ResetFib();
				return;
			}

			fibDead = true;

			// Posiciones abiertas: objetivos a ratio conservador 1:1
			foreach (string sig in openSignals.ToList())
			{
				if (!entryPx.ContainsKey(sig) || !stopPx.ContainsKey(sig)) continue;
				double e = entryPx[sig], s = stopPx[sig];
				double t = Round(e + (e - s));   // vale para compras y ventas
				SetProfitTarget(sig, CalculationMode.Price, t);
			}
			Print(string.Format("{0} Cambio de contexto {1} -> {2}. Objetivos ajustados a 1:1.", Time[0], old, newDir));
		}
		#endregion

		#region 15m — Swings y Fibonacci
		private void On15m()
		{
			if (direction == 0 || fibActive || groupsToday >= MaxGroupsPerDay) return;

			int hhmm = ToHHMM(Times[BIP_15M][0]);
			if (!CanOpenGroup(hhmm)) return;

			bool redCandle   = Closes[BIP_15M][0] < Opens[BIP_15M][0];
			bool greenCandle = Closes[BIP_15M][0] > Opens[BIP_15M][0];

			int lowAgo  = LowestBar(Lows[BIP_15M],  SwingLookback15m);
			int highAgo = HighestBar(Highs[BIP_15M], SwingLookback15m);

			if (direction == 1 && redCandle && lowAgo > highAgo)
			{
				// Swing alcista: origen = mínimo, extremo = máximo posterior
				TryCreateFib(1, Lows[BIP_15M][lowAgo], Highs[BIP_15M][highAgo]);
			}
			else if (direction == -1 && greenCandle && highAgo > lowAgo)
			{
				// Swing bajista: origen = máximo, extremo = mínimo posterior
				TryCreateFib(-1, Highs[BIP_15M][highAgo], Lows[BIP_15M][lowAgo]);
			}
		}

		private void TryCreateFib(int dir, double org, double ext)
		{
			if (Math.Abs(ext - org) < MinSwingTicks * TickSize) return;

			fibDir = dir;
			origin = org;
			extreme = ext;
			RecalcLevels();

			// El precio aún debe estar por encima (compras) / debajo (ventas) del 0.758
			double c = Closes[BIP_15M][0];
			if ((dir == 1 && c <= lvl758) || (dir == -1 && c >= lvl758)) return;

			fibActive     = true;
			fibDead       = false;
			groupConsumed = false;
			addsCount     = 0;
			entryPx.Clear();
			plannedEntry.Clear();
			stopPx.Clear();
			targetPx.Clear();
			qtyBySig.Clear();
			openSignals.Clear();

			SubmitEntries();
			Print(string.Format("{0} Nuevo Fibonacci {1}: origen {2} extremo {3} | 0.758={4} 0.886={5}",
				Times[BIP_15M][0], dir == 1 ? "COMPRA" : "VENTA", origin, extreme, lvl758, lvl886));
		}

		private void RecalcLevels()
		{
			double range = extreme - origin;               // negativo en ventas
			double off   = StopOffsetPoints * fibDir;

			lvl758 = Round(extreme - FibLevel1 * range);
			lvl886 = Round(extreme - FibLevel2 * range);

			// Stops estructurales: solo sirven para medir el objetivo (RATIO_RB)
			double structStop758 = Round(lvl758 - off);    // 2 pts detrás del 0.758
			double structStop886 = Round(origin - off);    // 2 pts detrás del origen del swing
			tgt758 = Round(lvl758 + RatioRB * (lvl758 - structStop758));
			tgt886 = Round(lvl886 + RatioRB * (lvl886 - structStop886));

			// Contratos para ganar ProfitTargetUSD; stop final para perder MaxRiskUSD / 2 (dos operaciones)
			double riskPerOp = MaxRiskUSD / 2.0;
			qty758  = QtyForProfit(lvl758, tgt758);
			qty886  = QtyForProfit(lvl886, tgt886);
			stop758 = StopForRisk(lvl758, ref qty758, riskPerOp);
			stop886 = StopForRisk(lvl886, ref qty886, riskPerOp);
		}

		private void SubmitEntries()
		{
			RegisterPlan(SIG_758, lvl758, stop758, tgt758, qty758);
			RegisterPlan(SIG_886, lvl886, stop886, tgt886, qty886);

			if (fibDir == 1)
			{
				o758 = EnterLongLimit(BIP_1M, true, qty758, lvl758, SIG_758);
				o886 = EnterLongLimit(BIP_1M, true, qty886, lvl886, SIG_886);
			}
			else
			{
				o758 = EnterShortLimit(BIP_1M, true, qty758, lvl758, SIG_758);
				o886 = EnterShortLimit(BIP_1M, true, qty886, lvl886, SIG_886);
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

			double ppc = Math.Abs(tgt - entry) * Instrument.MasterInstrument.PointValue;
			Print(string.Format("{0} Plan {1}: {2} contratos | entrada {3} stop {4} objetivo {5} | +${6:0.00} / -${7:0.00}",
				Time[0], sig, qty, entry, stop, tgt, ppc * qty,
				Math.Abs(entry - stop) * Instrument.MasterInstrument.PointValue * qty));
		}

		// Swing dinámico: si el precio extiende el extremo antes de cualquier llenado, se recalculan los niveles
		private void UpdatePendingOrders()
		{
			if (IsWorking(o758))
			{
				RegisterPlan(SIG_758, lvl758, stop758, tgt758, qty758);
				ChangeOrder(o758, qty758, lvl758, 0);
			}
			if (IsWorking(o886))
			{
				RegisterPlan(SIG_886, lvl886, stop886, tgt886, qty886);
				ChangeOrder(o886, qty886, lvl886, 0);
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
				cutNoNewDone   = cutCancelDone = cutFlattenDone = false;
			}

			if (Position.MarketPosition == MarketPosition.Flat)
				openSignals.Clear();

			// ---- Cortes horarios obligatorios ----
			if (InWindow(hhmm, FlattenTimeCT))
			{
				if (!cutFlattenDone)
				{
					CancelPendingEntries();
					Flatten();
					if (fibActive) fibDead = true;
					cutFlattenDone = true;
					Print(string.Format("{0} 15:10 CT: cierre forzado de posiciones.", Time[0]));
				}
				CheckGroupEnd();
				return;
			}

			if (InWindow(hhmm, CancelPendingTimeCT) && !cutCancelDone)
			{
				CancelPendingEntries();
				if (fibActive) fibDead = true;
				cutCancelDone = true;
				Print(string.Format("{0} 15:08 CT: cancelación masiva de órdenes límite pendientes.", Time[0]));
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

			// ---- Contexto 1H (ruptura intravela) ----
			CheckStructureBreak();

			// ---- Gestión del Fibonacci activo ----
			if (fibActive && !fibDead)
			{
				bool invalid = fibDir == 1 ? Low[0] < origin : High[0] > origin;
				if (invalid)
				{
					CancelPendingEntries();
					if (!groupConsumed) ResetFib();
					else fibDead = true;
					Print(string.Format("{0} Fibonacci invalidado: el precio rompió el origen {1}.", Time[0], origin));
				}
				else if (!groupConsumed)
				{
					bool newExtreme = fibDir == 1 ? High[0] > extreme : Low[0] < extreme;
					if (newExtreme)
					{
						extreme = fibDir == 1 ? High[0] : Low[0];
						RecalcLevels();
						UpdatePendingOrders();
					}
				}
			}

			// ---- Agregados de 1 minuto ----
			if (fibActive && groupConsumed && !InWindow(hhmm, CancelPendingTimeCT))
				TryAddOn();

			CheckGroupEnd();
			DrawFib();
		}

		private void TryAddOn()
		{
			if (addsCount >= MaxAddsPerGroup) return;

			bool mainOpen = openSignals.Contains(SIG_758) || openSignals.Contains(SIG_886);
			if (!mainOpen) return;
			if (fibDir == 1 && Position.MarketPosition != MarketPosition.Long) return;
			if (fibDir == -1 && Position.MarketPosition != MarketPosition.Short) return;

			// Stop heredado de la entrada principal más profunda que siga abierta
			string mainSig = openSignals.Contains(SIG_886) ? SIG_886 : SIG_758;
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

			// Riesgo repartido: con el agregado hay una operación activa más
			int    nOps      = ActiveOpsCount() + 1;
			double riskPerOp = MaxRiskUSD / nOps;

			addsCount++;
			string sig   = SIG_ADD + addsCount;
			double entry = Close[0];
			double tgt   = Round(entry + RatioRB * (entry - inhStop));   // objetivo medido con el stop heredado
			int    qty   = QtyForProfit(entry, tgt);
			double stop  = StopForRisk(entry, ref qty, riskPerOp);

			// Nunca más lejos que el stop heredado
			stop = fibDir == 1 ? Math.Max(stop, inhStop) : Math.Min(stop, inhStop);

			// Acercar los stops de las operaciones que ya están activas
			RebalanceStops(riskPerOp);

			RegisterPlan(sig, entry, stop, tgt, qty);

			if (fibDir == 1) EnterLong(BIP_1M, qty, sig);
			else             EnterShort(BIP_1M, qty, sig);

			Print(string.Format("{0} Micro-agregado {1}: {2} operaciones activas, riesgo ${3:0.00} cada una.",
				Time[0], sig, nOps, riskPerOp));
		}

		// Operaciones del grupo abiertas o pendientes de llenarse
		private int ActiveOpsCount()
		{
			int n = openSignals.Count;
			if (IsWorking(o758) && !openSignals.Contains(SIG_758)) n++;
			if (IsWorking(o886) && !openSignals.Contains(SIG_886)) n++;
			return n;
		}

		// Ajusta todos los stops activos a riskPerOp. Solo los acerca, nunca los aleja.
		private void RebalanceStops(double riskPerOp)
		{
			var sigs = new HashSet<string>(openSignals);
			if (IsWorking(o758)) sigs.Add(SIG_758);
			if (IsWorking(o886)) sigs.Add(SIG_886);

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
					Print(string.Format("{0} {1} cerrada: el stop de ${2:0.00} ya estaba superado.", Time[0], sig, riskPerOp));
					continue;
				}

				SetStopLoss(sig, CalculationMode.Price, newStop, false);
				stopPx[sig] = newStop;
				Print(string.Format("{0} Stop de {1} ajustado {2} -> {3} (riesgo ${4:0.00}).", Time[0], sig, curStop, newStop, riskPerOp));
			}
		}

		// El grupo termina cuando no quedan posiciones ni órdenes de entrada vivas
		private void CheckGroupEnd()
		{
			if (!fibActive) return;
			if (Position.MarketPosition != MarketPosition.Flat) return;
			if (IsWorking(o758) || IsWorking(o886)) return;
			if (groupConsumed || fibDead) ResetFib();
		}
		#endregion

		#region Eventos de órdenes
		protected override void OnOrderUpdate(Order order, double limitPrice, double stopPrice, int quantity,
			int filled, double averageFillPrice, OrderState orderState, DateTime time, ErrorCode error, string nativeError)
		{
			if (order.Name == SIG_758) o758 = order;
			else if (order.Name == SIG_886) o886 = order;
		}

		protected override void OnExecutionUpdate(Execution execution, string executionId, double price, int quantity,
			MarketPosition marketPosition, string orderId, DateTime time)
		{
			Order o = execution.Order;
			if (o == null) return;

			bool isEntry = o.Name == SIG_758 || o.Name == SIG_886 || o.Name.StartsWith(SIG_ADD);

			if (isEntry)
			{
				entryPx[o.Name] = o.AverageFillPrice;
				openSignals.Add(o.Name);

				// El grupo se consume al activarse la primera orden
				if (fibActive && !groupConsumed)
				{
					groupConsumed = true;
					groupsToday++;
					Print(string.Format("{0} Grupo consumido ({1}/{2}).", time, groupsToday, MaxGroupsPerDay));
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
			if (o.OrderState != OrderState.Filled) return;
			string fromSig = o.FromEntrySignal;
			if (!string.IsNullOrEmpty(fromSig)) openSignals.Remove(fromSig);

			// Regla cruzada: 0.758 llega a objetivo antes de activarse el 0.886 -> cancelar 0.886
			if (o.Name == "Profit target" && fromSig == SIG_758 && IsWorking(o886))
			{
				CancelOrder(o886);
				Print(string.Format("{0} 0.758 en objetivo: se cancela el 0.886 pendiente.", time));
			}
			// Si el 0.758 toca stop, el 0.886 sigue activo (no se hace nada).
		}
		#endregion

		#region Utilidades
		private void CancelPendingEntries()
		{
			if (IsWorking(o758)) CancelOrder(o758);
			if (IsWorking(o886)) CancelOrder(o886);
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
			o758 = o886 = null;
			RemoveDrawObject("FibOrigin");
			RemoveDrawObject("FibExtreme");
			RemoveDrawObject("Fib758");
			RemoveDrawObject("Fib886");
		}

		private void DrawFib()
		{
			if (!fibActive) return;
			Draw.HorizontalLine(this, "FibOrigin",  origin,  Brushes.Gray);
			Draw.HorizontalLine(this, "FibExtreme", extreme, Brushes.Gray);
			Draw.HorizontalLine(this, "Fib758",     lvl758,  Brushes.Gold);
			Draw.HorizontalLine(this, "Fib886",     lvl886,  Brushes.DodgerBlue);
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
			return hhmm >= StartTimeCT && hhmm < NoNewGroupsTimeCT;
		}
		#endregion

		#region Propiedades
		[NinjaScriptProperty]
		[Range(0.1, 1.0)]
		[Display(Name = "Nivel Fibonacci 11", Order = 1, GroupName = "1. Fibonacci")]
		public double FibLevel1 { get; set; }

		[NinjaScriptProperty]
		[Range(0.1, 1.0)]
		[Display(Name = "Nivel Fibonacci 2", Order = 2, GroupName = "1. Fibonacci")]
		public double FibLevel2 { get; set; }

		[NinjaScriptProperty]
		[Range(1, 200)]
		[Display(Name = "Swing lookback (velas 15m)", Order = 3, GroupName = "1. Fibonacci")]
		public int SwingLookback15m { get; set; }

		[NinjaScriptProperty]
		[Range(1, 1000)]
		[Display(Name = "Swing mínimo (ticks)", Order = 4, GroupName = "1. Fibonacci")]
		public int MinSwingTicks { get; set; }

		[NinjaScriptProperty]
		[Range(0.0, 100.0)]
		[Display(Name = "Stop detrás del nivel (puntos)", Order = 1, GroupName = "2. Riesgo")]
		public double StopOffsetPoints { get; set; }

		[NinjaScriptProperty]
		[Range(0.1, 100.0)]
		[Display(Name = "Ratio recompensa/riesgo (RATIO_RB)", Order = 2, GroupName = "2. Riesgo")]
		public double RatioRB { get; set; }

		[NinjaScriptProperty]
		[Range(1, 100000)]
		[Display(Name = "Profit objetivo por operación ($)", Order = 3, GroupName = "2. Riesgo")]
		public double ProfitTargetUSD { get; set; }

		[NinjaScriptProperty]
		[Range(1, 100000)]
		[Display(Name = "Riesgo máximo total ($, se reparte entre operaciones)", Order = 4, GroupName = "2. Riesgo")]
		public double MaxRiskUSD { get; set; }

		[NinjaScriptProperty]
		[Range(1, 1000)]
		[Display(Name = "Máx. contratos por operación", Order = 5, GroupName = "2. Riesgo")]
		public int MaxContracts { get; set; }

		[NinjaScriptProperty]
		[Range(0, 10)]
		[Display(Name = "Máx. agregados por grupo", Order = 6, GroupName = "2. Riesgo")]
		public int MaxAddsPerGroup { get; set; }

		[NinjaScriptProperty]
		[Range(1, 10)]
		[Display(Name = "Máx. grupos por día", Order = 7, GroupName = "2. Riesgo")]
		public int MaxGroupsPerDay { get; set; }

		[NinjaScriptProperty]
		[Range(2, 100)]
		[Display(Name = "Lookback estructura (velas 1H)", Order = 1, GroupName = "3. Contexto")]
		public int StructLookback1H { get; set; }

		[NinjaScriptProperty]
		[Range(1, 200)]
		[Display(Name = "EMA rápida 1m", Order = 2, GroupName = "3. Contexto")]
		public int EmaFast1mPeriod { get; set; }

		[NinjaScriptProperty]
		[Range(1, 200)]
		[Display(Name = "EMA lenta 1m", Order = 3, GroupName = "3. Contexto")]
		public int EmaSlow1mPeriod { get; set; }

		[NinjaScriptProperty]
		[Range(0, 2359)]
		[Display(Name = "Inicio operativa (HHMM CT)", Order = 1, GroupName = "4. Horarios CT")]
		public int StartTimeCT { get; set; }

		[NinjaScriptProperty]
		[Range(0, 2359)]
		[Display(Name = "Sin grupos nuevos (HHMM CT)", Order = 2, GroupName = "4. Horarios CT")]
		public int NoNewGroupsTimeCT { get; set; }

		[NinjaScriptProperty]
		[Range(0, 2359)]
		[Display(Name = "Cancelar pendientes (HHMM CT)", Order = 3, GroupName = "4. Horarios CT")]
		public int CancelPendingTimeCT { get; set; }

		[NinjaScriptProperty]
		[Range(0, 2359)]
		[Display(Name = "Cierre forzado (HHMM CT)", Order = 4, GroupName = "4. Horarios CT")]
		public int FlattenTimeCT { get; set; }
		#endregion
	}
}