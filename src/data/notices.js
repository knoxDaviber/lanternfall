// src/data/notices.js
// LANTERNFALL — full-screen documents shown before each chapter.
// Copy rules (assets/STYLE.md): terse, period colliery register, ledger /
// telegram / handwritten forms, ominous. No exclamation marks. No em dashes.
// No modern idioms. Plain hyphens and full stops only.
export const NOTICES = {
  gate: {
    kind: 'notice',
    heading: 'BY ORDER OF THE MANAGER',
    lines: [
      'The Great Lamp went out at the eleventh hour of Tuesday last.',
      'Every lamp in this town is to be kept lit from dark to dark.',
      'No soul is to be out after nine. The gate is barred at nine.',
      'The Lamp kept them down. It was the only thing that did.',
      'Carry oil. Carry light. Do not go down the line alone.',
    ],
    signed: 'E. Pryce, Under Manager, Hollowmere and District Colliery',
  },

  pithead: {
    kind: 'telegram',
    heading: 'WESTERN DISTRICT TELEGRAPH OFFICE',
    lines: [
      'HOLLOWMERE COLLIERY. NO WORD RECEIVED.',
      'THREE DAYS AND NO ANSWER TO THE MORNING CALL.',
      'THE COUNTY WANTS WORDS. SEND WORDS BY ANY HAND.',
      'IF THE LINE IS BROKEN SEND A MAN OVER THE HILL.',
      'ANSWER THIS. STOP.',
    ],
    signed: 'Telegram clerk, County Constabulary, Neath',
  },

  mouth: {
    kind: 'page',
    heading: 'POCKETBOOK, PICKED UP AT THE SHAFT HEAD',
    lines: [
      'Went down the low road with three others for oil.',
      'Came up four. Three of them are wrong now.',
      'They do not speak. They stand in the dark and they watch.',
      'Their eyes are lit. Not carried. Lit, as a wick is lit.',
      'I write it here so it is not only in my head.',
    ],
    signed: 'D. Rees, pitman',
  },

  chapel: {
    kind: 'letter',
    heading: 'FROM THE VICARAGE, HOLLOWMERE',
    lines: [
      'I have taken what faith is left below into the old chapel.',
      'It is carved in the rock under the pit and it holds the dark.',
      'We pray by candlelight and the candles are kept from the draught.',
      'The singing carries up the air shafts on some nights.',
      'I do not know who carries it back down to us.',
    ],
    signed: 'Rev. W. O. Leland, Vicar of St. Anwen\u2019s',
  },

  galleries: {
    kind: 'ledger',
    heading: 'OIL ISSUED, UNDERGROUND GALLERIES',
    lines: [
      'Monday. 4 gallons. 12 men. All accounted for.',
      'Tuesday. 4 gallons. 11 men. Two off sick.',
      'Wednesday. 6 gallons. 9 men. No answer for the third.',
      'Thursday. 2 gallons. 4 men. The last hand is not the clerk\u2019s.',
      'Friday. No oil left. No men left to issue it to.',
    ],
    signed: 'Counting house, Hollowmere and District Colliery',
  },

  lamp: {
    kind: 'letter',
    heading: 'A NOTE, UNADDRESSED',
    lines: [
      'The Lamp will not take a struck flame. It wants a living one.',
      'Mine is the last of ours and it is carried in the hand.',
      'I go down the line with it. Do not wait up for me.',
      'Mother is down there. She has been burning a long time.',
      'She does not want the Lamp. She wants what lit it.',
      'Bring oil. Bring more than a cart can hold.',
    ],
    signed: 'Elsa Morgan, daughter of the Lamp-keeper',
  },

  ending: {
    kind: 'notice',
    heading: 'POSTED AT THE TOWN GATE',
    lines: [
      'The Great Lamp burns again. The shafts are quiet.',
      'The gate is unbarred. The town sleeps behind it.',
      'Nothing is to be carried out of the pit.',
      'The light in the deep is steady. It has not moved.',
    ],
    signed: 'By order of the manager, Hollowmere',
  },
};
