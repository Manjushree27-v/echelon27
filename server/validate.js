/**
 * ECHELON'27 — server-side validation
 *
 * The browser already validates the form for a fast experience, but the server
 * NEVER trusts the browser: anything can be posted to an API with curl.
 */

'use strict';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
const PHONE_RE = /^[+]?[\d\s()-]{8,20}$/;

// Must match the <select> options in index.html and the domain pages.
const TRACKS = new Set([
  'Communication Technologies',
  'VLSI & Hardware Systems',
  'Defence & Aerospace',
  'AI & Intelligent Systems',
  'Healthcare Technologies',
  'Open Innovation',
]);

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * @returns {{errors: string[], payload: object, emails: string[], isBot: boolean}}
 */
function validate(body) {
  const errors = [];
  const b = body && typeof body === 'object' ? body : {};
  const teamSize = Number(b.teamSize);

  const payload = {
    teamName: str(b.teamName, 80),
    institution: str(b.institution, 120),
    city: str(b.city, 60),
    track: str(b.track, 60),
    teamSize,
    leader: {
      name: str(b.leader && b.leader.name, 80),
      email: str(b.leader && b.leader.email, 120).toLowerCase(),
      phone: str(b.leader && b.leader.phone, 20),
    },
    members: Array.isArray(b.members)
      ? b.members.slice(0, 3).map((m) => ({
          name: str(m && m.name, 80),
          email: str(m && m.email, 120).toLowerCase(),
          phone: str(m && m.phone, 20),
        }))
      : [],
    consent: b.consent === true,
  };

  // Honeypot: a hidden field no human fills in.
  const isBot = typeof b.website === 'string' && b.website.trim().length > 0;

  if (payload.teamName.length < 2) errors.push('Team name is required');
  if (payload.institution.length < 2) errors.push('Institution is required');
  if (payload.city.length < 2) errors.push('City is required');
  if (!TRACKS.has(payload.track)) errors.push('Unknown domain');
  if (![2, 3, 4].includes(teamSize)) errors.push('Team size must be 2 to 4');
  if (payload.members.length !== teamSize - 1) errors.push('Member details do not match the team size');

  if (payload.leader.name.length < 2) errors.push('Leader name is required');
  if (!EMAIL_RE.test(payload.leader.email)) errors.push('Leader email is invalid');
  if (!PHONE_RE.test(payload.leader.phone)) errors.push('Leader phone is invalid');

  payload.members.forEach((m, i) => {
    if (m.name.length < 2) errors.push(`Member ${i + 2} name is required`);
    if (!EMAIL_RE.test(m.email)) errors.push(`Member ${i + 2} email is invalid`);
    if (m.phone && !PHONE_RE.test(m.phone)) errors.push(`Member ${i + 2} phone is invalid`);
  });

  if (!payload.consent) errors.push('Consent is required');

  const emails = [payload.leader.email, ...payload.members.map((m) => m.email)];
  if (new Set(emails).size !== emails.length) errors.push('Every member needs a different email address');

  return { errors, payload, emails, isBot };
}

module.exports = { validate, TRACKS, EMAIL_RE, PHONE_RE };
