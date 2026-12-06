// Welcome mail templates: plain text with {{placeholder}} values.
// Pure functions, also used in the browser for the preview.

export const MAIL_PLACEHOLDERS = [
    { key: 'vorname', label: 'Vorname der eingeladenen Person' },
    { key: 'nachname', label: 'Nachname (kann leer sein)' },
    { key: 'name', label: 'Vor- und Nachname' },
    { key: 'benutzername', label: 'Benutzername für den Login' },
    { key: 'email', label: 'Mail-Adresse der eingeladenen Person' },
    { key: 'passwort', label: 'Einmalpasswort (nicht im Betreff erlaubt)' },
    { key: 'loginUrl', label: 'Adresse des Nexus' },
    { key: 'ablaufdatum', label: 'Datum, an dem die Einladung verfällt' },
    { key: 'eingeladenVon', label: 'Name der einladenden Person' },
] as const;

export type MailPlaceholder = (typeof MAIL_PLACEHOLDERS)[number]['key'];

export type MailTemplateValues = Record<MailPlaceholder, string>;

// The welcome mail is useless without these.
export const REQUIRED_BODY_PLACEHOLDERS: ReadonlyArray<MailPlaceholder> = ['benutzername', 'passwort'];

// Subjects show up in mail lists and notifications.
export const FORBIDDEN_SUBJECT_PLACEHOLDERS: ReadonlyArray<MailPlaceholder> = ['passwort'];

const PLACEHOLDER_PATTERN = /\{\{\s*([^{}]*?)\s*\}\}/g;

const knownKeys = new Set<string>(MAIL_PLACEHOLDERS.map((placeholder) => placeholder.key));

const isKnownPlaceholder = (key: string): key is MailPlaceholder => knownKeys.has(key);

export const findPlaceholders = (text: string): Array<string> => [...text.matchAll(PLACEHOLDER_PATTERN)].map((match) => match[1] ?? '');

/**
 * Returns error messages for subject and body. empty arrays if both are fine.
 */
export const validateMailTemplate = (subject: string, body: string): { subject: Array<string>; body: Array<string> } => {
    const subjectKeys = findPlaceholders(subject);
    const bodyKeys = findPlaceholders(body);
    const unknown = (keys: Array<string>): Array<string> => [...new Set(keys.filter((key) => !isKnownPlaceholder(key)))];

    const subjectErrors: Array<string> = [];
    const unknownInSubject = unknown(subjectKeys);
    if (unknownInSubject.length > 0) {
        subjectErrors.push(`Unbekannte Platzhalter: ${unknownInSubject.map((key) => `{{${key}}}`).join(', ')}`);
    }
    const forbidden = FORBIDDEN_SUBJECT_PLACEHOLDERS.filter((key) => subjectKeys.includes(key));
    if (forbidden.length > 0) {
        subjectErrors.push(`Im Betreff nicht erlaubt: ${forbidden.map((key) => `{{${key}}}`).join(', ')}`);
    }

    const bodyErrors: Array<string> = [];
    const unknownInBody = unknown(bodyKeys);
    if (unknownInBody.length > 0) {
        bodyErrors.push(`Unbekannte Platzhalter: ${unknownInBody.map((key) => `{{${key}}}`).join(', ')}`);
    }
    const missing = REQUIRED_BODY_PLACEHOLDERS.filter((key) => !bodyKeys.includes(key));
    if (missing.length > 0) {
        bodyErrors.push(`Fehlt im Text: ${missing.map((key) => `{{${key}}}`).join(', ')}`);
    }

    return { subject: subjectErrors, body: bodyErrors };
};

// Unknown placeholders stay as they are.
export const renderMailTemplate = (template: string, values: MailTemplateValues): string =>
    template.replaceAll(PLACEHOLDER_PATTERN, (match: string, key: string) => (isKnownPlaceholder(key) ? values[key] : match));

export const formatInvitationName = (firstName: string, lastName: string | null): string =>
    [firstName, lastName ?? '']
        .map((part) => part.trim())
        .filter((part) => part !== '')
        .join(' ');

// Sample values for the preview and the test mail.
export const getSampleTemplateValues = (options: { loginUrl: string; invitedBy: string; expiresOn: string }): MailTemplateValues => ({
    vorname: 'Martina',
    nachname: 'Mustermensch',
    name: 'Martina Mustermensch',
    benutzername: 'musterm01',
    email: 'martina.mustermensch@example.org',
    passwort: 'Wolke-Fahrrad7-Kompass',
    loginUrl: options.loginUrl,
    ablaufdatum: options.expiresOn,
    eingeladenVon: options.invitedBy,
});
