import { randomUUID } from 'crypto';
import { Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../db';
import { config } from '../config';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';

const USERNAME_REGEX = /^[a-zA-Z0-9_-]+$/;
const GUEST_NAME_REGEX = /^[a-zA-Z0-9áéíóúÁÉÍÓÚñÑ _-]+$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const DUMMY_BCRYPT_HASH = bcrypt.hashSync('dummy-password-timing-guard', 10);

export async function register(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { username, password } = req.body ?? {};

  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Usuario y contraseña son requeridos.' });
    return;
  }

  const normalizedUsername = username.trim();
  if (
    normalizedUsername.length < 3 ||
    normalizedUsername.length > 24 ||
    !USERNAME_REGEX.test(normalizedUsername)
  ) {
    res.status(400).json({
      error:
        'El nombre de usuario debe tener entre 3 y 24 caracteres y solo puede contener letras, números, guiones o guiones bajos.',
    });
    return;
  }

  if (password.length < 6 || password.length > 128) {
    res.status(400).json({
      error: 'La contraseña debe tener entre 6 y 128 caracteres.',
    });
    return;
  }

  try {
    const existingUser = await prisma.user.findUnique({
      where: { username: normalizedUsername },
    });

    if (existingUser) {
      await bcrypt.hash(password, 10);
      res.status(400).json({
        error: 'No se pudo completar el registro. Prueba con otro usuario o inicia sesión.',
      });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = await prisma.user.create({
      data: {
        username: normalizedUsername,
        password: hashedPassword,
        chips: 10000, // Fichas iniciales por defecto
      },
    });

    // Sign JWT
    const token = jwt.sign(
      { id: newUser.id, username: newUser.username, isGuest: false },
      config.jwtSecret,
      { expiresIn: '7d' }
    );

    res.status(201).json({
      message: 'Usuario registrado con éxito.',
      token,
      user: {
        id: newUser.id,
        username: newUser.username,
        chips: newUser.chips,
        isGuest: false,
      },
    });
  } catch (err) {
    console.error('Error en registro:', err);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
}

export async function login(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { username, password } = req.body ?? {};

  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Usuario y contraseña son requeridos.' });
    return;
  }

  const normalizedUsername = username.trim();
  if (!normalizedUsername || !password) {
    res.status(400).json({ error: 'Usuario y contraseña son requeridos.' });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { username: normalizedUsername },
    });

    if (!user) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      res.status(401).json({ error: 'Credenciales inválidas.' });
      return;
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      res.status(401).json({ error: 'Credenciales inválidas.' });
      return;
    }

    const token = jwt.sign(
      { id: user.id, username: user.username, isGuest: false },
      config.jwtSecret,
      { expiresIn: '7d' }
    );

    res.json({
      message: 'Inicio de sesión exitoso.',
      token,
      user: {
        id: user.id,
        username: user.username,
        chips: user.chips,
        isGuest: false,
      },
    });
  } catch (err) {
    console.error('Error en login:', err);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
}

export async function guestLogin(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { username, avatarColor, avatarIcon } = req.body ?? {};

  if (typeof username !== 'string') {
    res.status(400).json({ error: 'El apodo es requerido.' });
    return;
  }

  const normalized = username.trim();
  if (normalized.length < 2 || normalized.length > 20 || !GUEST_NAME_REGEX.test(normalized)) {
    res.status(400).json({
      error: 'El apodo debe tener entre 2 y 20 caracteres válidos.',
    });
    return;
  }

  const safeColor =
    typeof avatarColor === 'string' && HEX_COLOR_REGEX.test(avatarColor.trim())
      ? avatarColor.trim()
      : '#10b981';

  const safeIcon =
    typeof avatarIcon === 'string' ? Array.from(avatarIcon.trim()).slice(0, 2).join('') : '';

  const id = `guest_${randomUUID()}`;
  const token = jwt.sign(
    {
      id,
      username: normalized,
      isGuest: true,
      avatarColor: safeColor,
      avatarIcon: safeIcon,
    },
    config.jwtSecret,
    { expiresIn: '7d' }
  );

  res.status(200).json({
    message: 'Sesión rápida iniciada.',
    token,
    user: {
      id,
      username: normalized,
      chips: 10000,
      isGuest: true,
      avatarColor: safeColor,
      avatarIcon: safeIcon,
    },
  });
}

export async function getMe(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'No autorizado.' });
    return;
  }

  if (req.user.isGuest || req.user.id.startsWith('guest_')) {
    res.json({
      id: req.user.id,
      username: req.user.username,
      chips: 10000,
      isGuest: true,
      avatarColor: req.user.avatarColor || '#10b981',
      avatarIcon: req.user.avatarIcon || '',
    });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
    });

    if (!user) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    res.json({
      id: user.id,
      username: user.username,
      chips: user.chips,
      isGuest: false,
    });
  } catch (err) {
    console.error('Error en getMe:', err);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
}
