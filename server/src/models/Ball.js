import mongoose from 'mongoose';
import { config } from '../config.js';

const BALL_TTL_SECONDS = config.ballTtlSeconds;

const ballSchema = new mongoose.Schema({
  matchId: { type: String, required: true, index: true },
  cycle: { type: Number, required: true },
  seq: { type: Number, required: true },
  innings: { type: Number, required: true },
  over: { type: Number, required: true }, // 1-indexed over (1..maxOvers)
  ballInOver: { type: Number, required: true }, // legal ball count label within over
  displayOver: { type: String, required: true }, // e.g. "2.4"
  batter: { type: String, required: true },
  nonStriker: { type: String, required: true },
  bowler: { type: String, required: true },
  runsBat: { type: Number, required: true, default: 0 },
  extrasType: {
    type: String,
    enum: ['wide', 'noball', 'bye', 'legbye', null],
    default: null,
  },
  extrasRuns: { type: Number, required: true, default: 0 },
  totalRuns: { type: Number, required: true, default: 0 },
  isLegal: { type: Boolean, required: true, default: true },
  isWicket: { type: Boolean, required: true, default: false },
  wicketType: { type: String, default: null },
  dismissedBatter: { type: String, default: null },
  eventTag: { type: String, required: true }, // "0".."6", "W", "WD", "NB", "B", "LB"
  scoreSnapshot: {
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    overs: { type: String, default: '0.0' },
  },
  commentary: { type: String, default: '' },
  commentarySource: {
    type: String,
    enum: ['pending', 'template', 'gemini'],
    default: 'pending',
  },
  createdAt: {
    type: Date,
    default: Date.now,
    // 6-hour MongoDB TTL index: auto-expires old ball docs
    expires: BALL_TTL_SECONDS,
  },
});

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1 });

export const BALL_TTL_SECONDS_CONST = BALL_TTL_SECONDS;
export const Ball = mongoose.model('Ball', ballSchema);
