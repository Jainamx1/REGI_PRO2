import { z } from 'zod';

export type UserRole = 'admin' | 'operator';

export interface PublicUser {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: string | null;
}

export interface AuthStatusResponse {
  initialized: boolean;
  authenticated: boolean;
  locked: boolean;
  user: PublicUser | null;
  idleTimeoutMinutes: number;
}

export const FirstRunSetupSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(32, 'Username cannot exceed 32 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may contain letters, numbers, _, ., - only'),
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
});

export type FirstRunSetupInput = z.infer<typeof FirstRunSetupSchema>;

export interface FirstRunSetupResponse {
  user: PublicUser;
  recoveryKey: string;
}

export const LoginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

export type LoginInput = z.infer<typeof LoginSchema>;

export const UnlockSchema = z.object({
  password: z.string().min(1, 'Password is required'),
});

export const CreateUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(32)
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may contain letters, numbers, _, ., - only'),
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  role: z.enum(['admin', 'operator']),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
});

export type CreateUserInput = z.infer<typeof CreateUserSchema>;
