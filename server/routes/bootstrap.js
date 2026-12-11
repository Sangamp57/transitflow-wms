"use strict";

const express = require("express");
const { buildBootstrap } = require("../serialize");
const { publicUser } = require("../security");

const router = express.Router();

router.get("/bootstrap", async (req, res, next) => {
  try {
    const data = await buildBootstrap(publicUser(req.user));
    res.json(data);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
