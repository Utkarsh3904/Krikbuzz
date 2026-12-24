import mongoose from 'mongoose';

// Written LAST after pending predictions are scored, so crashes retry safely.
const scoredOverSchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  cycle: { type: Number, required: true },
  innings: { type: Number, required: true },
  over: { type: Number, required: true },
  actualRuns: { type: Number, required: true },
  actualBucket: {
    type: String,
    enum: ['0-5', '6-10', '11+'],
    required: true,
  },
  scoredAt: { type: Date, default: Date.now },
});

scoredOverSchema.index(
  { matchId: 1, cycle: 1, innings: 1, over: 1 },
  { unique: true }
);

export const ScoredOver = mongoose.model('ScoredOver', scoredOverSchema);
