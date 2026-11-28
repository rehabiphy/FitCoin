import mongoose from 'mongoose';

/**
 * A banner picture, stored in the database so every API server (AWS, Render)
 * serves the same file without shared disk or S3. The admin panel shrinks it to
 * 1600 px wide WebP before upload, so each one is a few hundred KB.
 */
const bannerImageSchema = new mongoose.Schema(
  {
    data: { type: Buffer, required: true },
    contentType: { type: String, required: true, enum: ['image/webp', 'image/jpeg', 'image/png'] },
    size: { type: Number, required: true },
  },
  { timestamps: true },
);

const BannerImage = mongoose.model('BannerImage', bannerImageSchema);

export default BannerImage;
