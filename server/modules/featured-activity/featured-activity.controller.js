const mongoose = require('mongoose');
const { catchAsync, AppError } = require('../../middleware/errorsMiddleware.js');
const Activity = require('../../models/ActivityModel.js');
const FeaturedActivities = require('../../models/FeaturedActivitiesModel.js');
const Form = require('../../models/FormModel.js');
const Submission = require('../../models/SubmissionModel.js');
const cloudinary = require('../../config/cloudinary.js');
const sanitizeHtml = require('sanitize-html');
const { deriveFieldIds, describeFieldIdProblems } = require('../../utils/fieldId');
const { assertIdentityFields } = require('../../utils/fieldIdentity');
const { VIEW_ROLES } = require('../../constants/roles');

/**
 * Whether this caller is allowed to see unpublished activities.
 *
 * Both conditions are required, and the second one is the important one. The
 * dashboard and the public site call the same endpoints, and the session cookie
 * rides along on every request - including the ones made by /events and the home
 * page. Deciding this from the role alone therefore leaks: a board member signed
 * into the dashboard in the same browser would see unpublished activities on the
 * public pages too, which is exactly what `showOnSite` exists to prevent.
 *
 * So it is page-driven, not identity-driven. The public hooks never send
 * `includeHidden`; only the dashboard does. An anonymous visitor who types
 * `?includeHidden=true` still gets nothing, because the role check fails, so the
 * flag cannot be used to reach a draft from outside.
 */
const wantsHidden = (req) =>
  req.query?.includeHidden === 'true' &&
  Boolean(req.user && VIEW_ROLES.includes(req.user.role));

/**
 * The extra query that hides unpublished activities.
 *
 * `= true`, not `$ne: false`: anything that is not explicitly published stays off
 * the public site, so a document that somehow lost the field disappears rather
 * than being shown by accident. Run
 * `server/scripts/backfill-activity-show-on-site.js` before deploying, or every
 * activity created before the field existed will vanish from the public pages.
 */
const visibleOnly = (req) => (wantsHidden(req) ? {} : { showOnSite: true });


/**
 >> each activity has a form associated with it. <<

 * POST    /api/activities --> create a new activity      (createActivity)
 * GET     /api/activities --> get all activities         (getActivities)
 * GET     /api/activities/:id --> get activity by id     (getActivityById)
 * PUT     /api/activities/:id --> update activity by id  (updateActivity)
 * DELETE  /api/activities/:id --> delete activity by id  (deleteActivity)
*/

const uploadToCloudinary = (buffer) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'activities' }, 
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );
    stream.end(buffer);
  });
};

const sanitizeHtmlOptions = {
  allowedTags: ["h1","h2","h3","p","b","i","em","strong","u","s","del","mark","ul","ol","li","a","br","hr","blockquote","code","pre","span"],
  allowedAttributes: {
    a: ["href","target","rel"],
    "*": ["class","style"],
  },
};

const addFeaturedActivity = async (req, res) => {
  try {
    const activityId = req.params.id;

    if (!mongoose.Types.ObjectId.isValid(activityId)) {
      return res.status(400).json({ message: "Invalid Activity ID format" });
    }

    let featuredDoc = await FeaturedActivities.findOne();

    // create new doc if it doesn't exist
    if (!featuredDoc) {
      featuredDoc = new FeaturedActivities({ activities: [] });
    }

    // ensure we don't have more than 2 activities
    if (featuredDoc.activities.length >= 2) {
      return res.status(400).json({ 
        message: "You can only display up to 2 activities. Please remove one first." 
      });
    }

    // avoid adding the same activity twice
    if (featuredDoc.activities.includes(activityId)) {
      return res.status(400).json({ message: "This activity is already featured." });
    }

    // add the activity to the list
    featuredDoc.activities.push(activityId);
    await featuredDoc.save();

    res.status(200).json({
      message: "Activity added to featured list successfully",
      data: featuredDoc.activities
    });

  } catch (error) {
    console.error("Error adding featured activity:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

const removeFeaturedActivity = async (req, res) => {
  try {
    const activityId = req.params.id;

    if (!mongoose.Types.ObjectId.isValid(activityId)) {
      throw new AppError("Invalid Activity ID format", 400);
    }

    // we use findOneAndUpdate to update the doc atomically
    const updatedDoc = await FeaturedActivities.findOneAndUpdate(
      {}, // we don't need to match anything
      { $pull: { activities: activityId } }, // remove the activity from the list
      { returnDocument: 'after' } // return the updated doc
    );

    // if no doc was found, return an error
    if (!updatedDoc) {
      throw new AppError("No featured activities list found.", 404);
    }

    res.status(200).json({
      message: "Activity removed from featured list successfully",
      data: updatedDoc.activities
    });

  } catch (error) {
    // console.error("Error removing featured activity:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

const getFeaturedActivities = catchAsync(async (req, res) => {
  // `.lean()` for the same reason as getActivities: without it Mongoose fills the
  // schema default into a populated document that has no stored value, so the
  // filter below and the reported flag would disagree.
  const featuredDoc = await FeaturedActivities.findOne().populate('activities').lean();
  // Same rule as the list: the featured carousel is on the public home page, so a
  // hidden activity must not sit in it. A dashboard reader still sees the full
  // set, or they could not check what is queued up there.
  const seesHidden = wantsHidden(req);
  const activities = (featuredDoc?.activities || []).filter(
    (a) => seesHidden || a.showOnSite === true
  );

  const formatted = await Promise.all(
    activities.map(async (activity) => {
      const form = await Form.findOne({ activityID: activity._id });
      return {
        _id: activity._id,
        title: activity.title,
        content: activity.content,
        description: activity.description,
        type: activity.type,
        speakers: activity.speakers,
        location: activity.location,
        startDate: activity.startDate,
        endDate: activity.endDate,
        createdAt: activity.createdAt,
        coverImage: activity.coverImage || "",
          registrationEnabled: activity.registrationEnabled,
          // Strict, to match the filter above: a document with no value for the
          // field is unpublished as far as the public site is concerned, so
          // reporting true for it here would put the toggle in the wrong position.
          showOnSite: activity.showOnSite === true,
          status: form ? form.status : "No Form Found",

        formID: form ? form._id : null,
      };
    })
  );

  res.json({ success: true, activities: formatted });
});

const swapFeaturedActivities = async (req, res) => {
  try {
    const featuredDoc = await FeaturedActivities.findOne();
    if (!featuredDoc || featuredDoc.activities.length < 2) {
      return res.status(400).json({ message: "Need exactly 2 featured activities to swap." });
    }
    featuredDoc.activities.reverse();
    await featuredDoc.save();
    res.status(200).json({
      message: "Featured activities swapped successfully",
      data: featuredDoc.activities
    });
  } catch (error) {
    res.status(500).json({ message: "Internal server error" });
  }
};


module.exports = {
  addFeaturedActivity,
  removeFeaturedActivity,
  getFeaturedActivities,
  swapFeaturedActivities,
};
