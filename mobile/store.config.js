/**
 * App Store listing, pushed with:  npx eas-cli metadata:push
 *
 * Nothing private lives in this file. Before pushing, set:
 *   REVIEW_CONTACT_FIRST_NAME, REVIEW_CONTACT_LAST_NAME,
 *   REVIEW_CONTACT_EMAIL, REVIEW_CONTACT_PHONE   (who Apple calls if review has questions)
 *   REVIEWER_PASSWORD   (or keep it in ~/24moments-backups/production-sample-logins.txt)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const SITE = 'https://admin.team24momentsphotography.in';
const REVIEWER_EMAIL = 'reviewer@24moments.app';

function reviewerPassword() {
  if (process.env.REVIEWER_PASSWORD) return process.env.REVIEWER_PASSWORD.trim();
  try {
    const file = fs.readFileSync(
      path.join(os.homedir(), '24moments-backups', 'production-sample-logins.txt'),
      'utf8',
    );
    const lines = file.split('\n');
    const at = lines.findIndex((l) => l.includes(REVIEWER_EMAIL));
    if (at >= 0 && lines[at + 1]) return lines[at + 1].trim();
  } catch {}
  return '';
}

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} before running eas metadata:push.`);
  return value;
}

const password = reviewerPassword();
if (!password) throw new Error('Reviewer password not found. Set REVIEWER_PASSWORD.');

const description = `Team24Moments is the official app of Team24Moments Photography. Book a shoot, follow your wedding, and stay in touch with the studio in one place.

FOR CUSTOMERS
• Book a photo or video shoot and choose the date, place and services
• See the studio's price quote and accept it in one tap
• Follow every wedding function (haldi, mehendi, wedding, reception and more) and who is covering it
• See live progress on the day: when the team arrives, starts and finishes
• Message the studio about your booking or wedding
• Get notified when your photos and videos are ready, and save delivered photos to your phone
• See what you have paid and what is left. Payments are made directly to the studio by cash or UPI

FOR THE STUDIO TEAM
Photographers, videographers, team leads and editors sign in with the account the studio gives them to:
• See today's jobs and upcoming assignments
• Start and finish a job, with arrival confirmed at the venue
• Chat with the team for each function
• Track editing and delivery

Your account, your data: you can delete your account at any time from Profile.`;

module.exports = {
  configVersion: 0,
  apple: {
    copyright: `${new Date().getFullYear()} Team24Moments Photography`,
    categories: ['PHOTO_AND_VIDEO', 'LIFESTYLE'],
    info: {
      'en-US': {
        title: 'Team24Moments',
        subtitle: 'Wedding & event photography',
        description,
        keywords: [
          'wedding', 'photography', 'photographer', 'videography', 'booking',
          'shoot', 'event', 'album', 'studio', 'haldi', 'reception',
        ],
        promoText: 'Book your shoot, follow your wedding day live, and get your photos from Team24Moments.',
        releaseNotes: 'First release.',
        supportUrl: `${SITE}/help`,
        privacyPolicyUrl: `${SITE}/privacy`,
      },
    },
    advisory: {
      alcoholTobaccoOrDrugUseOrReferences: 'NONE',
      contests: 'NONE',
      gamblingSimulated: 'NONE',
      gunsOrOtherWeapons: 'NONE',
      horrorOrFearThemes: 'NONE',
      matureOrSuggestiveThemes: 'NONE',
      medicalOrTreatmentInformation: 'NONE',
      profanityOrCrudeHumor: 'NONE',
      sexualContentGraphicAndNudity: 'NONE',
      sexualContentOrNudity: 'NONE',
      violenceCartoonOrFantasy: 'NONE',
      violenceRealistic: 'NONE',
      violenceRealisticProlongedGraphicOrSadistic: 'NONE',
      gambling: false,
      lootBox: false,
      unrestrictedWebAccess: false,
      advertising: false,
      ageAssurance: false,
      healthOrWellnessTopics: false,
      // Customers can message the studio about their own booking.
      messagingAndChat: true,
      parentalControls: false,
      userGeneratedContent: false,
      kidsAgeBand: null,
      ageRatingOverride: 'NONE',
      koreaAgeRatingOverride: 'NONE',
    },
    release: { phasedRelease: false },
    review: {
      firstName: required('REVIEW_CONTACT_FIRST_NAME'),
      lastName: required('REVIEW_CONTACT_LAST_NAME'),
      email: required('REVIEW_CONTACT_EMAIL'),
      phone: required('REVIEW_CONTACT_PHONE'),
      demoUsername: REVIEWER_EMAIL,
      demoPassword: password,
      demoRequired: true,
      notes: `Sign in with the demo account above. It is a customer account with sample bookings and a sample wedding, so every customer screen has data.

What the app is: the customer and staff app for one photography studio (Team24Moments Photography, India).

Payments: there is no payment inside the app. Customers pay the studio directly by cash or UPI for a real-world photography service; the app only shows the amount due and what has been recorded.

Staff screens: photographers, videographers, team leads and editors use accounts created by the studio. These screens show assigned jobs and let staff start and finish a shoot.

Location: asked only from staff while they start or finish a job at the venue. Never in the background.

Messages: customers can only message the studio about their own booking. There is no messaging between customers.

Account deletion: Profile > Delete account.`,
    },
  },
};
