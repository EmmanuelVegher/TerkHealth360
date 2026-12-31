import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

const FIELD_LABELS: Record<string, string> = {
  firstName: 'First Name',
  lastName: 'Last Name',
  middleName: 'Middle Name',
  gender: 'Gender / Sex',
  birthDate: 'Date of Birth',
  estimatedAge: 'Estimated Age',
  phone: 'Phone Number',
  email: 'Email Address',
  address: 'Street / Home Address',
  city: 'City / Town',
  stateOfOrigin: 'State of Origin',
  lga: 'LGA',
  nin: 'NIN',
  registrationType: 'Registration Category',
  nokName: 'Next of Kin Name',
  nokPhone: 'Next of Kin Phone',
  emergencyName: 'Emergency Contact Name',
  emergencyPhone: 'Emergency Contact Phone',
};

function humanizeFieldPath(path: (string | number)[]): string {
  if (!path || path.length === 0) return '';
  const last = String(path[path.length - 1]);
  if (FIELD_LABELS[last]) return FIELD_LABELS[last];
  return last
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

export const errorHandler = (
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  if (err instanceof ZodError) {
    const fieldErrors = err.errors.map((e) => {
      const field = e.path.join('.');
      const label = humanizeFieldPath(e.path);
      return {
        field,
        label,
        message: e.message,
      };
    });
    const errorMsg = fieldErrors
      .map((fe) => (fe.label ? `${fe.label}: ${fe.message}` : fe.message))
      .join(' • ');
    return res.status(400).json({
      status: 'error',
      statusCode: 400,
      message: errorMsg,
      error: errorMsg,
      fieldErrors,
    });
  }

  console.error(err.stack);
  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal Server Error';

  res.status(statusCode).json({
    status: 'error',
    statusCode,
    message,
    error: message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
};
