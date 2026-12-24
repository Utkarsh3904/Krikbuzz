import mongoose from 'mongoose';

const inningsSummarySchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  cycle: { type: Number, required: true },
  innings: { type: Number, required: true },
  battingTeam: { type: String, required: true },
  headline: { type: String, required: true },
  highlights: { type: [String], default: [] },
  stats: { type: mongoose.Schema.Types.Mixed, default: {} },
  source: { type: String, enum: ['template', 'gemini'], default: 'template' },
  createdAt: { type: Date, default: Date.now },
});

inningsSummarySchema.index(
  { matchId: 1, cycle: 1, innings: 1 },
  { unique: true }
);

export const InningsSummary = mongoose.model('InningsSummary', inningsSummarySchema);
