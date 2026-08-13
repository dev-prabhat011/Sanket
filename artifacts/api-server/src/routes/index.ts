import express from "express";
import healthRouter from "./health";
import telemetryRouter from "./telemetry";

const router = express.Router();

router.use(healthRouter);
router.use(telemetryRouter);

export default router;
