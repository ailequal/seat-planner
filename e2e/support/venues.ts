/**
 * Plans that are written straight into the browser's storage, for tests
 * that need a venue no test would want to click together.
 */

/**
 * A plan that uses everything the layout can draw: the three kinds of area,
 * round and rectangular tables turned by several angles, fixtures with a
 * long and a short label, a full table, an empty one and a guest without a
 * seat. The names hold accents, an apostrophe, a hyphen, Chinese, Arabic,
 * an emoji, markup, and some that are too long for their place.
 */
export interface StoredPlan {
  id: string;
  schemaVersion: number;
  revision: number;
  name: string;
  units: string;
  createdAt: string;
  updatedAt: string;
  guests: {
    id: string;
    firstName: string;
    lastName: string;
    reply?: string;
  }[];
  groups: unknown[];
  areas: {
    id: string;
    name: string;
    kind: string;
    x: number;
    y: number;
    width: number;
    depth: number;
  }[];
  tables: {
    id: string;
    label: string;
    capacity: number;
    x: number;
    y: number;
    rotation: number;
    shape: string;
    diameter?: number;
    width?: number;
    depth?: number;
    seatedSides?: string;
    endSeats?: boolean;
  }[];
  fixtures: {
    id: string;
    label: string;
    x: number;
    y: number;
    width: number;
    depth: number;
    rotation: number;
  }[];
  assignments: { guestId: string; tableId: string; seatIndex?: number }[];
  rules: unknown[];
}

export function everyShapeProject(): StoredPlan {
  return {
    id: "every-shape",
    schemaVersion: 3,
    revision: 1,
    name: "Every shape",
    units: "metric",
    createdAt: "2026-12-24T09:00:00.000Z",
    updatedAt: "2026-12-24T10:00:00.000Z",
    guests: [
      {
        id: "g0",
        firstName: "Ada",
        lastName: "Sample",
      },
      {
        id: "g1",
        firstName: "Bruno",
        lastName: "Example",
      },
      {
        id: "g2",
        firstName: "Zoë",
        lastName: "Álvarez",
      },
      {
        id: "g3",
        firstName: "Łukasz",
        lastName: "Żółć",
      },
      {
        id: "g4",
        firstName: "Maria Grazia",
        lastName: "D'Angelo",
      },
      {
        id: "g5",
        firstName: "Maximiliana-Josephine",
        lastName: "Wolfeschlegelsteinhausen",
      },
      {
        id: "g6",
        firstName: "王",
        lastName: "小明",
      },
      {
        id: "g7",
        firstName: "محمد",
        lastName: "علي",
      },
      {
        id: "g8",
        firstName: "Ada 🎉",
        lastName: "Party",
      },
      {
        id: "g9",
        firstName: "Solo",
        lastName: "",
      },
      {
        id: "g10",
        firstName: "",
        lastName: "Onlylast",
      },
      {
        id: "g11",
        firstName: "Jean-Baptiste Emmanuel",
        lastName: "Zorg",
      },
      {
        id: "g12",
        firstName: "Nia",
        lastName: "O'Neil",
      },
      {
        id: "g13",
        firstName: "Tom & Jerry",
        lastName: "<b>Bold</b>",
      },
      {
        id: "g14",
        firstName: "Élise",
        lastName: "Çelik",
      },
      {
        id: "g15",
        firstName: "Giovanni Battista",
        lastName: "Pergolesi",
      },
      {
        id: "g16",
        firstName: "Anne",
        lastName: "Marie",
      },
      {
        id: "g17",
        firstName: "Bo",
        lastName: "Li",
      },
      {
        id: "g18",
        firstName: "Christopher Alexander",
        lastName: "Montgomery-Smythe",
      },
      {
        id: "g19",
        firstName: "Dee",
        lastName: "Dee",
      },
      {
        id: "g20",
        firstName: "Eve",
        lastName: "Adams",
      },
      {
        id: "g21",
        firstName: "Frank",
        lastName: "Ocean",
      },
      {
        id: "g22",
        firstName: "Gina",
        lastName: "Lollo",
      },
      {
        id: "g23",
        firstName: "Hugo",
        lastName: "Boss",
      },
      {
        id: "g24",
        firstName: "Ivy",
        lastName: "League",
      },
      {
        id: "g25",
        firstName: "Jack",
        lastName: "Daniels",
      },
      {
        id: "g26",
        firstName: "Kim",
        lastName: "Possible",
      },
      {
        id: "g27",
        firstName: "Leo",
        lastName: "Nardo",
      },
      {
        id: "g28",
        firstName: "Mia",
        lastName: "Wallace",
      },
      {
        id: "g29",
        firstName: "Noa",
        lastName: "Ark",
      },
      {
        id: "g30",
        firstName: "Oli",
        lastName: "Garchy",
      },
      {
        id: "g31",
        firstName: "Pia",
        lastName: "Nista",
      },
      {
        id: "g32",
        firstName: "Quin",
        lastName: "Tessence",
      },
      {
        id: "g33",
        firstName: "Rex",
        lastName: "Imus",
      },
      {
        id: "g34",
        firstName: "Sue",
        lastName: "Preme",
      },
      {
        id: "g35",
        firstName: "Tia",
        lastName: "Ra",
      },
    ],
    groups: [],
    areas: [
      {
        id: "a1",
        name: "Hall",
        kind: "indoor",
        x: 0,
        y: 0,
        width: 1200,
        depth: 800,
      },
      {
        id: "a2",
        name: "Garden",
        kind: "outdoor",
        x: 1300,
        y: 0,
        width: 700,
        depth: 800,
      },
      {
        id: "a3",
        name: "Porch",
        kind: "covered",
        x: 0,
        y: 900,
        width: 1200,
        depth: 350,
      },
    ],
    tables: [
      {
        id: "t1",
        label: "Table 1",
        capacity: 8,
        x: 250,
        y: 250,
        rotation: 0,
        shape: "round",
        diameter: 150,
      },
      {
        id: "t2",
        label: "Table 2",
        capacity: 10,
        x: 650,
        y: 250,
        rotation: 45,
        shape: "round",
        diameter: 180,
      },
      {
        id: "t3",
        label: "Table 3",
        capacity: 6,
        x: 1000,
        y: 250,
        rotation: 0,
        shape: "rectangular",
        width: 180,
        depth: 80,
        seatedSides: "both",
        endSeats: false,
      },
      {
        id: "t4",
        label: "Head table",
        capacity: 5,
        x: 300,
        y: 560,
        rotation: 0,
        shape: "rectangular",
        width: 300,
        depth: 80,
        seatedSides: "one",
        endSeats: false,
      },
      {
        id: "t5",
        label: "Table 5",
        capacity: 8,
        x: 1650,
        y: 250,
        rotation: 90,
        shape: "rectangular",
        width: 180,
        depth: 80,
        seatedSides: "both",
        endSeats: true,
      },
      {
        id: "t6",
        label: "Table 6",
        capacity: 6,
        x: 1600,
        y: 520,
        rotation: -30,
        shape: "rectangular",
        width: 180,
        depth: 80,
        seatedSides: "both",
        endSeats: false,
      },
      {
        id: "t7",
        label: "The table of the friends from far away",
        capacity: 6,
        x: 880,
        y: 1075,
        rotation: 15,
        shape: "round",
        diameter: 120,
      },
      {
        id: "t8",
        label: "Empty",
        capacity: 4,
        x: 1000,
        y: 560,
        rotation: 0,
        shape: "round",
        diameter: 100,
      },
    ],
    fixtures: [
      {
        id: "f1",
        label: "Dance floor",
        x: 700,
        y: 620,
        width: 300,
        depth: 200,
        rotation: 0,
      },
      {
        id: "f2",
        label: "Bar",
        x: 1650,
        y: 700,
        width: 250,
        depth: 80,
        rotation: 30,
      },
      {
        id: "f3",
        label: "Buffet with a very long label that must wrap",
        x: 300,
        y: 1075,
        width: 260,
        depth: 90,
        rotation: 0,
      },
      {
        id: "f4",
        label: "DJ",
        x: 1100,
        y: 1075,
        width: 60,
        depth: 20,
        rotation: 90,
      },
    ],
    assignments: [
      {
        guestId: "g0",
        tableId: "t1",
        seatIndex: 0,
      },
      {
        guestId: "g1",
        tableId: "t1",
        seatIndex: 1,
      },
      {
        guestId: "g2",
        tableId: "t1",
        seatIndex: 2,
      },
      {
        guestId: "g3",
        tableId: "t1",
        seatIndex: 3,
      },
      {
        guestId: "g4",
        tableId: "t1",
        seatIndex: 4,
      },
      {
        guestId: "g5",
        tableId: "t1",
        seatIndex: 5,
      },
      {
        guestId: "g6",
        tableId: "t1",
        seatIndex: 6,
      },
      {
        guestId: "g7",
        tableId: "t1",
        seatIndex: 7,
      },
      {
        guestId: "g8",
        tableId: "t2",
        seatIndex: 1,
      },
      {
        guestId: "g9",
        tableId: "t2",
        seatIndex: 2,
      },
      {
        guestId: "g10",
        tableId: "t2",
        seatIndex: 3,
      },
      {
        guestId: "g11",
        tableId: "t2",
        seatIndex: 4,
      },
      {
        guestId: "g12",
        tableId: "t2",
        seatIndex: 5,
      },
      {
        guestId: "g13",
        tableId: "t2",
        seatIndex: 6,
      },
      {
        guestId: "g14",
        tableId: "t2",
        seatIndex: 7,
      },
      {
        guestId: "g15",
        tableId: "t3",
        seatIndex: 0,
      },
      {
        guestId: "g16",
        tableId: "t3",
        seatIndex: 1,
      },
      {
        guestId: "g17",
        tableId: "t3",
        seatIndex: 2,
      },
      {
        guestId: "g18",
        tableId: "t3",
        seatIndex: 3,
      },
      {
        guestId: "g19",
        tableId: "t3",
        seatIndex: 4,
      },
      {
        guestId: "g20",
        tableId: "t3",
        seatIndex: 5,
      },
      {
        guestId: "g21",
        tableId: "t4",
        seatIndex: 0,
      },
      {
        guestId: "g22",
        tableId: "t4",
        seatIndex: 1,
      },
      {
        guestId: "g23",
        tableId: "t4",
        seatIndex: 2,
      },
      {
        guestId: "g24",
        tableId: "t5",
        seatIndex: 0,
      },
      {
        guestId: "g25",
        tableId: "t5",
        seatIndex: 1,
      },
      {
        guestId: "g26",
        tableId: "t5",
        seatIndex: 2,
      },
      {
        guestId: "g27",
        tableId: "t5",
        seatIndex: 3,
      },
      {
        guestId: "g28",
        tableId: "t5",
        seatIndex: 4,
      },
      {
        guestId: "g29",
        tableId: "t6",
        seatIndex: 0,
      },
      {
        guestId: "g30",
        tableId: "t6",
        seatIndex: 1,
      },
      {
        guestId: "g31",
        tableId: "t6",
        seatIndex: 2,
      },
      {
        guestId: "g32",
        tableId: "t6",
        seatIndex: 3,
      },
      {
        guestId: "g33",
        tableId: "t7",
        seatIndex: 0,
      },
      {
        guestId: "g34",
        tableId: "t7",
        seatIndex: 1,
      },
      {
        guestId: "g35",
        tableId: "t7",
      },
    ],
    rules: [],
  };
}

/**
 * A hall with round tables in rows of ten, and guests at their seats. The
 * tables are named "Table 1" onward and the guests "Guest 1 Sample" onward,
 * unless the caller names them.
 */
export function hallPlan(input: {
  tables: number;
  guestsPerTable: number;
  tableLabel?: (index: number) => string;
  guestName?: (index: number) => { firstName: string; lastName: string };
}): StoredPlan {
  const rows = Math.ceil(input.tables / 10);
  const tables = Array.from({ length: input.tables }, (_, index) => ({
    id: `t${index}`,
    label: input.tableLabel?.(index) ?? `Table ${index + 1}`,
    capacity: Math.max(1, input.guestsPerTable),
    x: 250 + (index % 10) * 320,
    y: 250 + Math.floor(index / 10) * 350,
    rotation: 0,
    shape: "round",
    diameter: 150,
  }));
  const guests = Array.from(
    { length: input.tables * input.guestsPerTable },
    (_, index) => ({
      id: `g${index}`,
      ...(input.guestName?.(index) ?? {
        firstName: `Guest ${index + 1}`,
        lastName: "Sample",
      }),
    }),
  );
  return {
    id: "hall",
    schemaVersion: 3,
    revision: 1,
    name: "Hall plan",
    units: "metric",
    createdAt: "2026-12-24T09:00:00.000Z",
    updatedAt: "2026-12-24T10:00:00.000Z",
    guests,
    groups: [],
    areas: [
      {
        id: "a1",
        name: "Hall",
        kind: "indoor",
        x: 0,
        y: 0,
        width: 3400,
        depth: 150 + rows * 350,
      },
    ],
    tables,
    fixtures: [],
    assignments: guests.map((guest, index) => ({
      guestId: guest.id,
      tableId: `t${Math.floor(index / input.guestsPerTable)}`,
      seatIndex: index % input.guestsPerTable,
    })),
    rules: [],
  };
}
