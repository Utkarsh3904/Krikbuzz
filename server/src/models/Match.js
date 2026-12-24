import mongoose from 'mongoose';

const openPredictionSchema = new mongoose.Schema(
  {
    cycle: { type: Number, required: true, default: 1 },
    innings: { type: Number, required: true, default: 1 },
    over: { type: Number, required: true, default: 1 },
    // Set atomically to true BEFORE ball 1 of (cycle, innings, over) is bowled
    locked: { type: Boolean, required: true, default: false },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true }, // e.g. "demo"
    title: { type: String, required: true },
    teamA: { type: String, required: true },
    teamB: { type: String, required: true },
    shortA: { type: String, required: true },
    shortB: { type: String, required: true },
    rosterA: { type: [String], default: [] },
    rosterB: { type: [String], default: [] },
    format: { type: String, default: 'T10' },
    maxOvers: { type: Number, required: true, default: 10 },
    status: {
      type: String,
      enum: ['live', 'innings_break', 'completed'],
      default: 'live',
    },
    cycle: { type: Number, required: true, default: 1 },
    currentInnings: { type: Number, required: true, default: 1 },
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    target: { type: Number, default: null },
    tossInfo: { type: String, default: '' },
    result: { type: String, default: null },
    // Strictly monotonically increasing across all cycles (never resets to 0)
    latestSeq: { type: Number, required: true, default: 0 },
    openPrediction: {
      type: openPredictionSchema,
      required: true,
      default: () => ({ cycle: 1, innings: 1, over: 1, locked: false }),
    },
    paused: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const Match = mongoose.model('Match', matchSchema);
