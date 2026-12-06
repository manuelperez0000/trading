import express from "express";
import botsRouter from "./bots.js";
import botRequestRouter from "./botRequest.js";
import imagesRouter from "./images.js";
import responser from "../utils/responser.js";
import postsRouter from "./posts.js";
import paymentsRouter from "./payments.js";
import subscriptionPlansRouter from "./subscriptionPlans.js";
import subscriptionsRouter from "./subscriptions.js";
import usersRouter from "./users.js";

const router = express.Router();

router.get("/", (req, res) => {
  return responser.success({
    res,
    message: "Welcome to the API!",
  });
});

router.use("/users", usersRouter);
router.use("/posts", postsRouter);
router.use("/bots", botsRouter);
router.use("/botRequest", botRequestRouter);
router.use("/images", imagesRouter);
router.use("/payments", paymentsRouter);
router.use("/subscription-plans", subscriptionPlansRouter);
router.use("/plans", subscriptionPlansRouter);
router.use("/subscriptions", subscriptionsRouter);

export default router;