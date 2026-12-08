export interface SampleRequest {
  id: string;
  title: string;
  text: string;
}

export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: 'bakery',
    title: 'Bakery Website',
    text: 'Hi, we need a modern website for our bakery, and we need it quickly. Keep it simple, with online ordering and our logo. We want to launch before Diwali. Budget is flexible.',
  },
  {
    id: 'clinic-booking',
    title: 'Dental Clinic Portal',
    text: 'Hello! Looking for a clean, professional website for our dental clinic on WordPress. We need 5 pages: Home, Services, Doctors, Gallery, Contact, plus appointment booking and a contact form. We will provide all text and photos. Target launch is 2026-12-20 with a budget of $1,800, etc.',
  },
  {
    id: 'fitness-app',
    title: 'Fitness App',
    text: 'Hey, I want to build a user-friendly mobile app like Uber for personal trainers. Needs to look modern, work ASAP, and be affordable. We only have a few screens in mind right now.',
  },
];
