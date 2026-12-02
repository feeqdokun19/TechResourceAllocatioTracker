import test from 'node:test';
import assert from 'node:assert/strict';

import {
  updateResourceProfileSchema,
} from '../../src/modules/users/validators/resource-profile.validator.js';

test('rejects an empty professional profile update', () => {
  const result = updateResourceProfileSchema.safeParse({});

  assert.equal(result.success, false);
});

test('rejects profileCompletedAt because it is service-managed', () => {
  const result = updateResourceProfileSchema.safeParse({
    professionalSummary: 'Backend developer',
    profileCompletedAt: new Date(),
  });

  assert.equal(result.success, false);
});

test('accepts valid professional profile fields', () => {
  const result = updateResourceProfileSchema.safeParse({
    professionalSummary: 'Experienced backend developer',
    yearsOfExperience: 5,
    highestQualification: 'BSc Computer Science',
    education: [
      {
        institution: 'University of Lagos',
        qualification: 'BSc',
        fieldOfStudy: 'Computer Science',
        startYear: 2015,
        endYear: 2019,
      },
    ],
    certifications: [
      {
        name: 'AWS Certified Developer',
        issuingOrganization: 'Amazon Web Services',
        issueDate: '2024-01-15',
        expiryDate: '2027-01-15',
        credentialId: 'AWS-DEV-2024',
      },
    ],
  });

  assert.equal(result.success, true);
});

test('rejects education end year earlier than start year', () => {
  const result = updateResourceProfileSchema.safeParse({
    education: [
      {
        institution: 'University of Lagos',
        qualification: 'BSc',
        startYear: 2020,
        endYear: 2018,
      },
    ],
  });

  assert.equal(result.success, false);
});

test('rejects certification expiry date earlier than issue date', () => {
  const result = updateResourceProfileSchema.safeParse({
    certifications: [
      {
        name: 'AWS Certification',
        issuingOrganization: 'Amazon Web Services',
        issueDate: '2025-01-15',
        expiryDate: '2024-01-15',
      },
    ],
  });

  assert.equal(result.success, false);
});

test('rejects invalid years of experience', () => {
  const negative = updateResourceProfileSchema.safeParse({
    yearsOfExperience: -1,
  });

  const excessive = updateResourceProfileSchema.safeParse({
    yearsOfExperience: 81,
  });

  const decimal = updateResourceProfileSchema.safeParse({
    yearsOfExperience: 2.5,
  });

  assert.equal(negative.success, false);
  assert.equal(excessive.success, false);
  assert.equal(decimal.success, false);
});

test('rejects unknown fields in the professional profile', () => {
  const result = updateResourceProfileSchema.safeParse({
    professionalSummary: 'Backend developer',
    unexpectedField: 'not allowed',
  });

  assert.equal(result.success, false);
});
