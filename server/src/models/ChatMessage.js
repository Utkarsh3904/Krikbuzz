import mongoose from 'mongoose';

const chatMessageSchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  cycle: { type: Number, required: true, default: 1 },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, required: true },
  userRole: { type: String, enum: ['fan', 'admin'], default: 'fan' },
  text: { type: String, required: true, maxlength: 500 },
  createdAt: { type: Date, default: Date.now },
});

chatMessageSchema.index({ matchId: 1, cycle: 1, createdAt: -1 });

export const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);
