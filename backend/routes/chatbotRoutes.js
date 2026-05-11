const express = require('express');
const { sendChatMessage } = require('../controllers/chatbotController');

const router = express.Router();

router.post('/message', sendChatMessage);

module.exports = router;
