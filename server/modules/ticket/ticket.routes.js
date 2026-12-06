const express = require('express');
const ticketRouter = express.Router();
const { 
  scanTicket, 
  updateAttendance,
} = require('./ticket.controller');

const { protect, authorize } = require('../../middleware/authMiddleware');
const { VIEW_ROLES, SCAN_ROLES } = require('../../constants/roles');

// Scan. Scanner's one action, and board/xcom may do it too. A plain
//    "member" is excluded: they have no dashboard at all.
ticketRouter.post('/scan', protect, authorize(...SCAN_ROLES), scanTicket);

// Attendance toggle on the submissions table. Sits before the generic
// /:userid/:formid lookup so the more specific path always wins.
ticketRouter.put('/:id/attendance', protect, authorize(...VIEW_ROLES), updateAttendance);

module.exports = ticketRouter; 
