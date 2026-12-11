// Sample songs until real recommendations exist. All artists and songs are made up.
// Each artist has a few songs so "Already heard it" can swap to another by the same artist,
// and there are enough artists that "VERY familiar" can swap to someone new.

const s = (title, artist, color) => ({ title, artist, color });

export const POOL = {
  main: [
    s('Neon Tide', 'Halcyon Drive', '#2ec4b6'),
    s('Paper Lanterns', 'Mira Okoye', '#ffb703'),
    s('Low Orbit', 'Fennel', '#06d6a0'),
    s('Glass Coast', 'Halcyon Drive', '#48cae4'),
    s('Saltwater Letters', 'Mira Okoye', '#f4a261'),
    s('Greenhouse', 'Fennel', '#80b918'),
    s('After Hours Arcade', 'Halcyon Drive', '#4361ee'),
    s('Morning Static', 'Mira Okoye', '#e9c46a'),
    s('Slow Burn Summer', 'Fennel', '#f77f00'),
    s('Night Bus Home', 'Velvet Transit', '#7209b7'),
    s('Amber Lines', 'Velvet Transit', '#e76f51'),
    s('Terminal Glow', 'Velvet Transit', '#4cc9f0'),
    s('Second Floor', 'Lucy Arden', '#f15bb5'),
    s('Paper Moon Club', 'Lucy Arden', '#9b5de5'),
    s('Hallway Light', 'Lucy Arden', '#fee440'),
    s('Fields Again', 'Northwind Choir', '#90be6d'),
    s('Ember Season', 'Northwind Choir', '#f94144'),
    s('Quiet Harbor', 'Northwind Choir', '#577590')
  ],
  rare: [
    s('Slow Static', 'The Overgrowth', '#8d6bff'),
    s('Cold Honey', 'Juno Vale', '#ff7a59'),
    s('Glass Highway', 'Static Bloom', '#3a86ff'),
    s('Moss Radio', 'The Overgrowth', '#52b788'),
    s('Wax & Wire', 'Juno Vale', '#d4a373'),
    s('Signal Fade', 'Static Bloom', '#00b4d8'),
    s('Tapeworm Lullaby', 'The Overgrowth', '#b5838d'),
    s('Ninth Floor', 'Juno Vale', '#ef476f'),
    s('Parking Lot Comet', 'Static Bloom', '#ffd166'),
    s('Copper Rain', 'Ilse Marrow', '#c97c5d'),
    s('Lantern Fish', 'Ilse Marrow', '#118ab2'),
    s('Undertow', 'Ilse Marrow', '#073b4c'),
    s('Field Recording #4', 'Kestrel Kids', '#a7c957'),
    s('Bicycle Ghost', 'Kestrel Kids', '#e0e1dd'),
    s('Shallow End', 'Kestrel Kids', '#4ea8de'),
    s('Hymn for a Vending Machine', 'Moth Cathedral', '#ff9f1c'),
    s('Fluorescent', 'Moth Cathedral', '#cbf3f0'),
    s('Dim Hours', 'Moth Cathedral', '#6d597a')
  ]
};
