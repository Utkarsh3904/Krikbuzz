import mongoose from 'mongoose';

const simulatorLeaseSchema = new mongoose.Schema({
  _id: { type: String, required: true }, // matchId, e.g. "demo"
  ownerId: { type: String, required: true },
  leaseUntil: { type: Date, required: true },
});

export const SimulatorLease = mongoose.model('SimulatorLease', simulatorLeaseSchema);
