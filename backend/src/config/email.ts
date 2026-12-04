import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

interface EmailConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromName: string;
  fromEmail: string;
}

const getEmailConfig = (): EmailConfig | null => {
  const {
    SMTP_HOST,
    SMTP_PORT,
    SMTP_SECURE,
    SMTP_USER,
    SMTP_PASSWORD,
    SMTP_FROM_NAME,
    SMTP_FROM_EMAIL,
  } = process.env;

  if (
    !SMTP_HOST ||
    !SMTP_PORT ||
    !SMTP_USER ||
    !SMTP_PASSWORD ||
    !SMTP_FROM_EMAIL
  ) {
    return null;
  }

  const port = Number(SMTP_PORT);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be a valid port number');
  }

  const secureValue = (SMTP_SECURE ?? 'false').toLowerCase();

  if (!['true', 'false'].includes(secureValue)) {
    throw new Error('SMTP_SECURE must be true or false');
  }

  return {
    host: SMTP_HOST,
    port,
    secure: secureValue === 'true',
    user: SMTP_USER,
    password: SMTP_PASSWORD,
    fromName: SMTP_FROM_NAME || 'Tech Resource & Allocation Tracker',
    fromEmail: SMTP_FROM_EMAIL,
  };
};

export const isEmailConfigured = (): boolean => getEmailConfig() !== null;

export const createEmailTransport = (): {
  transporter: Transporter;
  from: string;
} => {
  const config = getEmailConfig();

  if (!config) {
    throw new Error(
      'Email delivery is not configured. Check the SMTP environment variables.',
    );
  }

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.password,
    },
  });

  return {
    transporter,
    from: `"${config.fromName}" <${config.fromEmail}>`,
  };
};
