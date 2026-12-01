import mongoose from 'mongoose';

/**
 * One distribution of coins from the admin panel to one or more members.
 * The coins themselves are ledger rows (Transaction, refKey "grant:<id>:<userId>");
 * this keeps who sent what, and the recipient list so an interrupted send can be finished.
 */
const coinGrantSchema = new mongoose.Schema(
  {
    // Made by the panel, one per send: a retried request can't create a second grant
    requestId: { type: String, required: true, unique: true },
    amount: { type: Number, required: true }, // per member
    title: { type: String, required: true, maxlength: 60 },
    message: { type: String, maxlength: 160 },
    notify: { type: Boolean, default: true },
    recipients: { type: [mongoose.Schema.Types.ObjectId], select: false },
    recipientCount: { type: Number, required: true },
    credited: { type: Number, default: 0 },
    status: { type: String, enum: ['running', 'completed', 'failed'], default: 'running' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    byName: { type: String },
    completedAt: { type: Date },
  },
  { timestamps: true },
);

coinGrantSchema.index({ createdAt: -1 });

const CoinGrant = mongoose.model('CoinGrant', coinGrantSchema);

export default CoinGrant;
