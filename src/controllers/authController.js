import { readFile } from 'node:fs/promises';
import bcrypt from 'bcrypt';
import createHttpError from 'http-errors';
import Handlebars from 'handlebars';
import jwt from 'jsonwebtoken';
import { isObjectIdOrHexString } from 'mongoose';
import { FIFTEEN_MINUTES } from '../constants/time.js';
import { User } from '../models/user.js';
import {
  clearSessionCookies,
  createSession,
  setSessionCookies,
} from '../services/auth.js';
import { Session } from '../models/session.js';
import { sendEmail } from '../utils/sendMail.js';

const resetEmailTemplate = Handlebars.compile(
  await readFile(
    new URL('../templates/reset-password-email.html', import.meta.url),
    'utf8',
  ),
);
const resetEmailResponse = { message: 'Password reset email sent successfully' };

export const registerUser = async (req, res) => {
  const { email, password } = req.body;

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw createHttpError(400, 'Email in use');
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const newUser = await User.create({
    email,
    password: hashedPassword,
  });

  const newSession = await createSession(newUser._id);

  setSessionCookies(res, newSession);

  res.status(201).json(newUser);
};

export const loginUser = async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email });
  if (!user) {
    throw createHttpError(401, 'Invalid credentials');
  }

  const isValidPassword = await bcrypt.compare(password, user.password);
  if (!isValidPassword) {
    throw createHttpError(401, 'Invalid credentials');
  }

  await Session.deleteOne({ userId: user._id });

  const newSession = await createSession(user._id);

  setSessionCookies(res, newSession);

  res.status(200).json(user);
};

export const logoutUser = async (req, res) => {
  const { sessionId } = req.cookies;

  if (sessionId) {
    await Session.deleteOne({ _id: sessionId });
  }

  clearSessionCookies(res);

  res.status(204).send();
};

export const refreshUserSession = async (req, res) => {
  const { sessionId, refreshToken } = req.cookies;

  if (!sessionId || !refreshToken) {
    throw createHttpError(401, 'Missing session credentials');
  }

  const session = await Session.findOne({
    _id: sessionId,
    refreshToken,
  });

  if (!session) {
    throw createHttpError(401, 'Session not found');
  }

  const isSessionTokenExpired = session.refreshTokenValidUntil < new Date();

  if (isSessionTokenExpired) {
    await session.deleteOne();
    clearSessionCookies(res);
    throw createHttpError(401, 'Session token expired');
  }

  await session.deleteOne();

  const newSession = await createSession(session.userId);
  setSessionCookies(res, newSession);

  res.status(200).json({
    message: 'Session refreshed',
  });
};

export const requestResetEmail = async (req, res) => {
  const { email } = req.body;

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(200).json(resetEmailResponse);
  }

  const token = jwt.sign(
    { sub: user.id, email: user.email },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: FIFTEEN_MINUTES / 1000 },
  );
  const resetUrl = new URL('/reset-password', process.env.FRONTEND_DOMAIN);
  resetUrl.searchParams.set('token', token);

  try {
    await sendEmail({
      from: process.env.SMTP_FROM,
      to: user.email,
      subject: 'Reset your Notes API password',
      html: resetEmailTemplate({
        username: user.username || user.email,
        resetUrl: resetUrl.href,
      }),
    });
  } catch (error) {
    throw createHttpError(
      500,
      'Failed to send the email, please try again later.',
      { cause: error },
    );
  }

  res.status(200).json(resetEmailResponse);
};

export const resetPassword = async (req, res) => {
  const { token, password } = req.body;
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is required for password reset');
  }

  let payload;
  try {
    payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch {
    throw createHttpError(401, 'Invalid or expired token');
  }

  const { sub, email, exp } = payload ?? {};
  if (
    !isObjectIdOrHexString(sub) ||
    typeof email !== 'string' ||
    !email ||
    typeof exp !== 'number'
  ) {
    throw createHttpError(401, 'Invalid or expired token');
  }

  const user = await User.findOne({ _id: sub, email });
  if (!user) {
    throw createHttpError(404, 'User not found');
  }

  user.password = await bcrypt.hash(password, 10);
  await user.save();

  res.status(200).json({ message: 'Password reset successfully' });
};
