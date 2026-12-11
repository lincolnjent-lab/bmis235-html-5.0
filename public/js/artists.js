// Artists for "Who are you?", grouped by genre. Within a genre, artists next to each
// other sound the most alike, so "a similar artist" means the nearest one in the list.
// NEAR lists the genres closest to each genre, for when one runs out.

export const GENRES = {
  'Pop': {
    color: '#ff5d8f',
    artists: ['Taylor Swift', 'Olivia Rodrigo', 'Sabrina Carpenter', 'Dua Lipa', 'Ariana Grande', 'Billie Eilish', 'Harry Styles', 'Chappell Roan', 'Lady Gaga', 'Charli XCX', 'Tate McRae', 'Gracie Abrams', 'Conan Gray', 'Lorde']
  },
  'Hip-Hop': {
    color: '#ffb703',
    artists: ['Kendrick Lamar', 'J. Cole', 'Drake', 'Travis Scott', 'Tyler, the Creator', 'Mac Miller', 'Kanye West', 'Future', 'Metro Boomin', '21 Savage', 'Doechii', 'JID', 'A$AP Rocky', 'Childish Gambino']
  },
  'R&B': {
    color: '#c77dff',
    artists: ['SZA', 'Frank Ocean', 'The Weeknd', 'Daniel Caesar', 'Brent Faiyaz', 'Steve Lacy', 'Summer Walker', 'Jhené Aiko', 'H.E.R.', 'Giveon', 'Kali Uchis', 'Victoria Monét', 'Bryson Tiller', 'Usher']
  },
  'Indie': {
    color: '#2ec4b6',
    artists: ['Phoebe Bridgers', 'boygenius', 'Mitski', 'Clairo', 'beabadoobee', 'Japanese Breakfast', 'Faye Webster', 'Alvvays', 'Snail Mail', 'Soccer Mommy', 'Men I Trust', 'Beach House', 'Cigarettes After Sex', 'Mac DeMarco']
  },
  'Rock': {
    color: '#e63946',
    artists: ['Arctic Monkeys', 'The Strokes', 'Fleetwood Mac', 'Queen', 'The Beatles', 'Red Hot Chili Peppers', 'Foo Fighters', 'Nirvana', 'Radiohead', 'Tame Impala', 'The Killers', 'Green Day', 'Paramore', 'Twenty One Pilots']
  },
  'Electronic': {
    color: '#4cc9f0',
    artists: ['Fred again..', 'Daft Punk', 'Disclosure', 'Kaytranada', 'Flume', 'Odesza', 'Fisher', 'Skrillex', 'Porter Robinson', 'Calvin Harris', 'Avicii', 'Swedish House Mafia', 'Jamie xx', 'Four Tet']
  },
  'Country': {
    color: '#f4a261',
    artists: ['Morgan Wallen', 'Zach Bryan', 'Luke Combs', 'Chris Stapleton', 'Kacey Musgraves', 'Tyler Childers', 'Noah Kahan', 'Lainey Wilson', 'Megan Moroney', 'Jelly Roll', 'Post Malone', 'Shaboozey', 'Dolly Parton', 'Johnny Cash']
  },
  'Latin': {
    color: '#06d6a0',
    artists: ['Bad Bunny', 'Karol G', 'Peso Pluma', 'Rosalía', 'Rauw Alejandro', 'Feid', 'J Balvin', 'Shakira', 'Grupo Frontera', 'Ozuna', 'Daddy Yankee', 'Myke Towers', 'Young Miko', 'Tainy']
  },
  'K-Pop': {
    color: '#f15bb5',
    artists: ['BTS', 'NewJeans', 'Stray Kids', 'BLACKPINK', 'SEVENTEEN', 'TWICE', 'aespa', 'LE SSERAFIM', 'IVE', 'ENHYPEN', 'Jungkook', 'ROSÉ', 'ILLIT', 'TXT']
  },
  'Metal': {
    color: '#8d99ae',
    artists: ['Metallica', 'Bring Me The Horizon', 'Sleep Token', 'Slipknot', 'System Of A Down', 'Deftones', 'Linkin Park', 'Gojira', 'Ghost', 'Iron Maiden', 'Black Sabbath', 'Korn', 'Avenged Sevenfold', 'Spiritbox']
  },
  'Folk': {
    color: '#90be6d',
    artists: ['Hozier', 'Bon Iver', 'Sufjan Stevens', 'Fleet Foxes', 'Gregory Alan Isakov', 'Iron & Wine', 'The Lumineers', 'Mumford & Sons', 'Vance Joy', 'Mt. Joy', 'Lizzy McAlpine', 'Joni Mitchell', 'Big Thief', 'Adrianne Lenker']
  },
  'Jazz': {
    color: '#e9c46a',
    artists: ['Miles Davis', 'John Coltrane', 'Laufey', 'Norah Jones', 'Chet Baker', 'Ella Fitzgerald', 'Nina Simone', 'Herbie Hancock', 'Kamasi Washington', 'Robert Glasper', 'BADBADNOTGOOD', 'Thelonious Monk', 'Esperanza Spalding', 'Bill Evans']
  }
};

export const NEAR = {
  'Pop': ['K-Pop', 'R&B', 'Indie'],
  'Hip-Hop': ['R&B', 'Latin', 'Electronic'],
  'R&B': ['Hip-Hop', 'Pop', 'Jazz'],
  'Indie': ['Folk', 'Rock', 'Pop'],
  'Rock': ['Indie', 'Metal', 'Folk'],
  'Electronic': ['Pop', 'Hip-Hop', 'Indie'],
  'Country': ['Folk', 'Rock', 'Pop'],
  'Latin': ['Pop', 'Hip-Hop', 'R&B'],
  'K-Pop': ['Pop', 'R&B', 'Electronic'],
  'Metal': ['Rock', 'Electronic', 'Indie'],
  'Folk': ['Indie', 'Country', 'Jazz'],
  'Jazz': ['R&B', 'Folk', 'Hip-Hop']
};

// Apple's genre names (from its search) matched to ours.
const APPLE = [
  [/hip.?hop|rap/, 'Hip-Hop'], [/r&b|soul/, 'R&B'], [/k-?pop|korean/, 'K-Pop'], [/latin|reggaeton|urbano|regional mexican|musica mexicana/, 'Latin'],
  [/metal|hard rock/, 'Metal'], [/country|americana/, 'Country'], [/folk|singer.?songwriter/, 'Folk'], [/jazz|blues/, 'Jazz'],
  [/dance|electronic|house|techno|edm/, 'Electronic'], [/alternative|indie/, 'Indie'], [/rock/, 'Rock'], [/pop/, 'Pop']
];
export const genreFromApple = (name = '') => APPLE.find(([re]) => re.test(name.toLowerCase()))?.[1] || null;

const squash = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
const INDEX = new Map(Object.entries(GENRES).flatMap(([genre, g]) => g.artists.map((name) => [squash(name), { name, genre }])));
export const ALL_ARTISTS = [...INDEX.values()];

// Find an artist in the list from what someone typed ("the weeknd", "Tyler the creator"…).
export function findArtist(typed) {
  const key = squash(typed);
  if (!key) return null;
  return INDEX.get(key) || INDEX.get(key.replace(/^the/, '')) || INDEX.get(`the${key}`) || null;
}
