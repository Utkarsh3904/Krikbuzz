import { User, Match } from './models/index.js';
import { hashPassword } from './auth/password.js';
import { config } from './config.js';

const DEMO_ROSTER_A = [
  'R. Sharma',
  'Y. Jaiswal',
  'V. Kohli',
  'S. Yadav',
  'H. Pandya',
  'R. Pant',
  'A. Patel',
  'R. Jadeja',
  'J. Bumrah',
  'A. Singh',
  'M. Siraj',
];

const DEMO_ROSTER_B = [
  'T. Head',
  'M. Marsh',
  'S. Smith',
  'G. Maxwell',
  'M. Stoinis',
  'T. David',
  'J. Inglis',
  'P. Cummins',
  'M. Starc',
  'A. Zampa',
  'J. Hazlewood',
];

export async function seedDatabase() {
  // 1. Seed admin user idempotently
  const existingAdmin = await User.findOne({ email: config.admin.email });
  if (!existingAdmin) {
    const passwordHash = await hashPassword(config.admin.password);
    await User.create({
      email: config.admin.email,
      name: config.admin.name,
      passwordHash,
      role: 'admin',
    });
    console.log(`[seed] Created admin user: ${config.admin.email}`);
  } else if (existingAdmin.role !== 'admin') {
    existingAdmin.role = 'admin';
    await existingAdmin.save();
  }

  // 2. Seed always-live 'demo' match idempotently
  const existingDemo = await Match.findById('demo');
  if (!existingDemo) {
    await Match.create({
      _id: 'demo',
      title: 'India vs Australia — Live T10 Showcase',
      teamA: 'India',
      teamB: 'Australia',
      shortA: 'IND',
      shortB: 'AUS',
      rosterA: DEMO_ROSTER_A,
      rosterB: DEMO_ROSTER_B,
      format: 'T10',
      maxOvers: config.demoMaxOvers,
      status: 'live',
      cycle: 1,
      currentInnings: 1,
      battingTeam: 'India',
      bowlingTeam: 'Australia',
      target: null,
      tossInfo: 'India won the toss and elected to bat first',
      result: null,
      latestSeq: 0,
      openPrediction: { cycle: 1, innings: 1, over: 1, locked: false },
      paused: false,
    });
    console.log('[seed] Created demo match (id: "demo")');
  }
}
