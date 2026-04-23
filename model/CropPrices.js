const mongoose = require('mongoose');

const commoditySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    uppercase: true,
    trim: true
  },
  price: {
    type: String, // Kept as String to preserve symbols like '₹' and units like '/qtl'
    required: true
  },
  change: {
    type: String, // Stores the percentage and the arrow symbol
    required: true
  },
  trend: {
    type: String,
    enum: ['up', 'down'], // Validates that trend can only be one of these two values
    required: true,
    lowercase: true
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

const Commodity = mongoose.model('Commodity', commoditySchema);

module.exports = Commodity;

 /*name | price | change | trend*/