import express from "express";
import healthRouter from "./health";
import telemetryRouter from "./telemetry";
import sarvamRouter from "./sarvam";

const router = express.Router();

router.use(healthRouter);
router.use(telemetryRouter);
router.use(sarvamRouter);

export default router;
