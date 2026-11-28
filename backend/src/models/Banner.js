import mongoose from 'mongoose';

/**
 * A home-screen banner in the app, managed in the admin panel ("App banners").
 * Two carousels: `top` (under the balance card) and `bottom` (under "This week").
 * Shown while active, from startsAt until endsAt (whole IST days; endsAt is the
 * midnight after the last day, null = no end).
 */
const bannerSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    image: { type: mongoose.Schema.Types.ObjectId, ref: 'BannerImage', required: true },
    placement: { type: String, enum: ['top', 'bottom'], default: 'top' },
    sortOrder: { type: Number, default: 0 },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, default: null },
    active: { type: Boolean, default: true },
    // What tapping it does: nothing, open an app screen, or open a web page
    linkType: { type: String, enum: ['none', 'screen', 'url'], default: 'none' },
    linkTarget: { type: String, default: null },
  },
  { timestamps: true },
);

bannerSchema.index({ placement: 1, sortOrder: 1 });

const Banner = mongoose.model('Banner', bannerSchema);

export default Banner;
