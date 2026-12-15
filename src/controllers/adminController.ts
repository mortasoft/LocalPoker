import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../db';

export async function listUsers(_req: Request, res: Response): Promise<void> {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        chips: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ users });
  } catch (err) {
    console.error('Error al listar usuarios (admin):', err);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
}

export async function resetUserPassword(req: Request, res: Response): Promise<void> {
  const { username, newPassword } = req.body ?? {};

  if (typeof username !== 'string' || typeof newPassword !== 'string') {
    res.status(400).json({ error: 'username y newPassword son requeridos.' });
    return;
  }

  const normalizedUsername = username.trim();
  if (!normalizedUsername) {
    res.status(400).json({ error: 'El nombre de usuario es requerido.' });
    return;
  }

  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({
      error: 'La nueva contraseña debe tener entre 6 y 128 caracteres.',
    });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { username: normalizedUsername },
    });

    if (!user) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword },
    });

    res.json({
      message: 'Contraseña restablecida con éxito.',
      user: {
        id: user.id,
        username: user.username,
      },
    });
  } catch (err) {
    console.error('Error al restablecer contraseña (admin):', err);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
}
