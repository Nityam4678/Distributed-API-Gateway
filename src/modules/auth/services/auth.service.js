const crypto = require('crypto');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const AppError = require('../../../common/errors/app-error');
const { signAccessToken } = require('../../../common/security/jwt');
const env = require('../../../config/env');
const User = require('../models/user.model');
const RefreshToken = require('../models/refresh-token.model');

const SALT_ROUNDS = 12;

function hashTokenId(tokenId) {
  return crypto.createHash('sha256').update(tokenId).digest('hex');
}

function extractRefreshExpiry(refreshToken) {
  const decoded = JSON.parse(Buffer.from(refreshToken.split('.')[1], 'base64url').toString('utf8'));

  if (!decoded.exp) {
    throw new AppError('Refresh token is invalid', 401);
  }

  return new Date(decoded.exp * 1000);
}

async function createTokenPair(user) {
  const accessToken = signAccessToken({
    email: user.email,
    role: user.role
  }, {
    subject: user._id.toString()
  });

  const refreshJti = new mongoose.Types.ObjectId().toHexString();
  const refreshToken = signAccessToken({
    type: 'refresh'
  }, {
    subject: user._id.toString(),
    jwtid: refreshJti,
    expiresIn: env.jwtRefreshExpiresIn
  });

  const tokenHash = hashTokenId(refreshJti);
  const expiresAt = extractRefreshExpiry(refreshToken);

  await RefreshToken.create({
    user: user._id,
    tokenHash,
    expiresAt
  });

  return {
    accessToken,
    refreshToken
  };
}

async function register({ name, email, password }) {
  const normalizedEmail = email.toLowerCase().trim();
  const existingUser = await User.findOne({ email: normalizedEmail });

  if (existingUser) {
    throw new AppError('Email is already registered', 409);
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash
  });

  const tokens = await createTokenPair(user);

  return {
    user: user.toSafeJSON(),
    ...tokens
  };
}

async function login({ email, password }) {
  const normalizedEmail = email.toLowerCase().trim();
  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');

  if (!user || !user.isActive) {
    throw new AppError('Invalid credentials', 401);
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

  if (!isPasswordValid) {
    throw new AppError('Invalid credentials', 401);
  }

  const tokens = await createTokenPair(user);

  return {
    user: user.toSafeJSON(),
    ...tokens
  };
}

async function refreshTokens(refreshToken) {
  let decoded;

  try {
    decoded = JSON.parse(Buffer.from(refreshToken.split('.')[1], 'base64url').toString('utf8'));
  } catch (error) {
    throw new AppError('Refresh token is invalid', 401);
  }

  if (decoded.type !== 'refresh' || !decoded.jti || !decoded.sub) {
    throw new AppError('Refresh token is invalid', 401);
  }

  const tokenHash = hashTokenId(decoded.jti);
  const storedToken = await RefreshToken.findOne({
    tokenHash,
    revokedAt: null
  });

  if (!storedToken) {
    throw new AppError('Refresh token is revoked or expired', 401);
  }

  const user = await User.findById(decoded.sub);

  if (!user || !user.isActive) {
    throw new AppError('User not authorized', 401);
  }

  storedToken.revokedAt = new Date();
  await storedToken.save();

  const tokens = await createTokenPair(user);
  const newRefreshDecoded = JSON.parse(Buffer.from(tokens.refreshToken.split('.')[1], 'base64url').toString('utf8'));
  storedToken.replacedByTokenHash = hashTokenId(newRefreshDecoded.jti);
  await storedToken.save();

  return {
    user: user.toSafeJSON(),
    ...tokens
  };
}

async function logout(refreshToken) {
  if (!refreshToken) {
    throw new AppError('Refresh token is required', 400);
  }

  let decoded;

  try {
    decoded = JSON.parse(Buffer.from(refreshToken.split('.')[1], 'base64url').toString('utf8'));
  } catch (error) {
    throw new AppError('Refresh token is invalid', 401);
  }

  const tokenHash = hashTokenId(decoded.jti);
  const storedToken = await RefreshToken.findOne({ tokenHash });

  if (storedToken && !storedToken.revokedAt) {
    storedToken.revokedAt = new Date();
    await storedToken.save();
  }

  return { message: 'Logged out successfully' };
}

async function getCurrentUser(userId) {
  const user = await User.findById(userId);

  if (!user || !user.isActive) {
    throw new AppError('User not authorized', 401);
  }

  return user.toSafeJSON();
}

module.exports = {
  register,
  login,
  refreshTokens,
  logout,
  getCurrentUser
};