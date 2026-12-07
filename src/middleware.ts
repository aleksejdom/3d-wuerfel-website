import { defineMiddleware } from 'astro:middleware';
import { smtpSelfCheck } from './lib/smtp-check';

export const onRequest = defineMiddleware((_ctx, next) => {
  smtpSelfCheck();
  return next();
});
