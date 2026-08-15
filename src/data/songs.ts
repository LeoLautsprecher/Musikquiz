export type Song = {
  id: string
  title: string
  folder: string
  stems: {
    name: string
    file: string
  }[]
}

export const songs: Song[] = [
  {
    id: "admiral-crumple-keeps-flowing",
    title: "Admiral Crumple — Keeps Flowing",
    folder: "AdmiralCrumple_KeepsFlowing",
    stems: [
      { name: 'Kick 1', file: '01_Kick1.wav' },
      { name: 'Kick 2', file: '02_Kick2.wav' },
      { name: 'Snare', file: '03_Snare.wav' },
      { name: 'Hat 1', file: '04_Hat1.wav' },
      { name: 'Hat 2', file: '05_Hat2.wav' },
      { name: 'Sample', file: '06_Sample.wav' },
      { name: 'Lead Vox', file: '07_LeadVox.wav' },
      { name: 'Lead Vox Double 1', file: '08_LeadVoxDouble1.wav' },
      { name: 'Lead Vox Double 2', file: '09_LeadVoxDouble2.wav' },
    ],
  },
  {
    id: "big-stone-culture-fragile-thoughts",
    title: "Big Stone Culture — Fragile Thoughts",
    folder: "BigStoneCulture_FragileThoughts",
    stems: [
      { name: 'Kick', file: '01_Kick.wav' },
      { name: 'Snare', file: '02_Snare.wav' },
      { name: 'Overheads', file: '03_Overheads.wav' },
      { name: 'Percussion', file: '04_Percussion.wav' },
      { name: 'Bass', file: '05_Bass.wav' },
      { name: 'Guitar', file: '06_Gtr.wav' },
      { name: 'Lead Vox', file: '07_LeadVox.wav' },
    ],
  },
  {
    id: "ian-dearden-terania-creek-walking",
    title: "Ian Dearden — Terania Creek Walking",
    folder: "IanDearden_TeraniaCreekWalking",
    stems: [
      { name: 'Kick', file: '01_Kick.wav' },
      { name: 'Snare', file: '02_Snare.wav' },
      { name: 'Snare Sample', file: '03_SnareSample.wav' },
      { name: 'HiHat', file: '04_HiHat.wav' },
      { name: 'Overheads', file: '05_Overheads.wav' },
      { name: 'Tom', file: '06_Tom.wav' },
      { name: 'Percussion', file: '07_Percussion.wav' },
      { name: 'Loop SFX', file: '08_LoopSFX.wav' },
      { name: 'Bass', file: '09_Bass.wav' },
      { name: 'Synth 1', file: '10_Synth1.wav' },
      { name: 'Synth 2', file: '11_Synth2.wav' },
      { name: 'Organ', file: '12_Organ.wav' },
    ],
  },
]
