const express = require('express');
const featuredActivityRouter = express.Router();
const {
  addFeaturedActivity,
  removeFeaturedActivity,
  getFeaturedActivities,
  swapFeaturedActivities
} = require('./featured-activity.controller');
const { protect, authorize, optionalProtect } = require('../../middleware/authMiddleware');
const { WRITE_ROLES } = require('../../constants/roles');

featuredActivityRouter.get('/featured', optionalProtect, getFeaturedActivities);
featuredActivityRouter.post('/swap-featured', protect, authorize(...WRITE_ROLES), swapFeaturedActivities);
featuredActivityRouter.post('/:id/add-featured', protect, authorize(...WRITE_ROLES), addFeaturedActivity);
featuredActivityRouter.delete('/:id/remove-featured', protect, authorize(...WRITE_ROLES), removeFeaturedActivity);

module.exports = featuredActivityRouter;
