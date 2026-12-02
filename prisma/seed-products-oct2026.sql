-- ---------------------------------------------------------------------------
-- LOUELLA BAKERY — Product Catalog Seed
-- Source: Oct30-Nov13-2026.xlsx. GENERATED — do not edit by hand. Regenerate with:
--   node scripts/generate-workbook-seeds.mjs Oct30-Nov13-2026.xlsx --tag oct2026 --through 2026-11-10
--
-- Owns: Product. Run FIRST of the four oct2026 files.
--
-- ⚠ TRUNCATE ... CASCADE wipes every table that references Product: Inventory
-- (and its adjustments), Production, ProductionOrderItem, Recipe/RecipeItem,
-- ProductPriceHistory and ProductAlias. Run it only on a database whose
-- operational data you mean to replace with this workbook.
--
-- ORDER: id = sortOrder = the row's position on the day sheet, so the app
-- lists products exactly as the printed sheet does. Page 1 -> BREAD, page 2 ->
-- CAKE, page 3 -> SPECIAL, the "Bote:" block and page 4 -> MISCELLANEOUS.
--
-- NAMING RULE (temporary, until the bakery renames these on its own sheets):
-- a label listed at more than one price is more than one product, and each
-- gets its usual price appended so the names are unique:
--   Spanish Bread ₱5           page 1
--   Pandesal Pack ₱40          page 1
--   Pandesal Pack ₱1000        page 1
--   Spanish Bread ₱8           page 2
--   Bonette ₱30                page 3
--   Bonette ₱8                 page 3
--   Litro ₱10                  Bote: block
--   Kasalo ₱10                 Bote: block
--   Cobra ₱5                   Bote: block
--   Vitamilk ₱5                Bote: block
--   Vitamilk ₱25               page 4
--   Cobra ₱20                  page 4
--   Kasalo ₱35                 page 4
--   Litro ₱45                  page 4
-- The original labels still import through the app: see
-- seed-product-aliases-oct2026.sql.
--
-- A label the bakery lists on two pages as two deliveries is split by page
-- (same label, same price; page-scoped aliases route the sheet's rows):
--   Pandesal AM                page 1
--   Pandesal PM                page 2
--
-- Same label at the same price is otherwise one product listed twice:
--   (none)
--
-- price = the price on 2026-11-10, the last sheet read.
-- date  = 2026-10-31, the first day with counts, so the missing-entries
--         report does not flag days before the bakery started on the app.
-- ---------------------------------------------------------------------------

BEGIN;

TRUNCATE TABLE "Product" RESTART IDENTITY CASCADE;

INSERT INTO "Product" (id, name, type, "sortOrder", price, "isActive", date, "createdAt") VALUES
  (  1, 'Buns Big',             'BREAD',           1,    38.00, true, DATE '2026-10-31', NOW()),
  (  2, 'Buns Small',           'BREAD',           2,    28.00, true, DATE '2026-10-31', NOW()),
  (  3, 'Buns Hotdog',          'BREAD',           3,    38.00, true, DATE '2026-10-31', NOW()),
  (  4, 'Cinnamon Round',       'BREAD',           4,    40.00, true, DATE '2026-10-31', NOW()),
  (  5, 'Ensaymada Big',        'BREAD',           5,    30.00, true, DATE '2026-10-31', NOW()),
  (  6, 'Ensaymada Small',      'BREAD',           6,     8.00, true, DATE '2026-10-31', NOW()),
  (  7, 'Pandecoco',            'BREAD',           7,    10.00, true, DATE '2026-10-31', NOW()),
  (  8, 'Pandesal AM',          'BREAD',           8,     3.00, true, DATE '2026-10-31', NOW()),
  (  9, 'Pineapple Pie',        'BREAD',           9,     8.00, true, DATE '2026-10-31', NOW()),
  ( 10, 'Putok Square',         'BREAD',          10,     7.00, true, DATE '2026-10-31', NOW()),
  ( 11, 'Raisin Bread',         'BREAD',          11,    72.00, true, DATE '2026-10-31', NOW()),
  ( 12, 'Silang Small',         'BREAD',          12,    12.00, true, DATE '2026-10-31', NOW()),
  ( 13, 'Spanish Bread ₱5',     'BREAD',          13,     5.00, true, DATE '2026-10-31', NOW()),
  ( 14, 'Sweet Monay',          'BREAD',          14,    45.00, true, DATE '2026-10-31', NOW()),
  ( 15, 'Tasty Jumbo',          'BREAD',          15,    75.00, true, DATE '2026-10-31', NOW()),
  ( 16, 'Tasty Medium',         'BREAD',          16,    65.00, true, DATE '2026-10-31', NOW()),
  ( 17, 'Tasty Small',          'BREAD',          17,    40.00, true, DATE '2026-10-31', NOW()),
  ( 18, 'Toasted Small',        'BREAD',          18,    30.00, true, DATE '2026-10-31', NOW()),
  ( 19, 'Toasted Med',          'BREAD',          19,    32.00, true, DATE '2026-10-31', NOW()),
  ( 20, 'Toasted Large',        'BREAD',          20,    35.00, true, DATE '2026-10-31', NOW()),
  ( 21, 'Others',               'BREAD',          21,    20.00, true, DATE '2026-10-31', NOW()),
  ( 22, 'Bread 1',              'BREAD',          22,    15.00, true, DATE '2026-10-31', NOW()),
  ( 23, 'Bread 2',              'BREAD',          23,    20.00, true, DATE '2026-10-31', NOW()),
  ( 24, 'Bread 3',              'BREAD',          24,    30.00, true, DATE '2026-10-31', NOW()),
  ( 25, 'Bread 4',              'BREAD',          25,    25.00, true, DATE '2026-10-31', NOW()),
  ( 26, 'Jumbo',                'BREAD',          26,    75.00, true, DATE '2026-10-31', NOW()),
  ( 27, 'Med',                  'BREAD',          27,    65.00, true, DATE '2026-10-31', NOW()),
  ( 28, 'Small',                'BREAD',          28,    40.00, true, DATE '2026-10-31', NOW()),
  ( 29, 'Halfmoon',             'BREAD',          29,     7.00, true, DATE '2026-10-31', NOW()),
  ( 30, 'Ensaymada Pack',       'BREAD',          30,    35.00, true, DATE '2026-10-31', NOW()),
  ( 31, 'Silang Pack',          'BREAD',          31,    45.00, true, DATE '2026-10-31', NOW()),
  ( 32, 'Putok Pack',           'BREAD',          32,    30.00, true, DATE '2026-10-31', NOW()),
  ( 33, 'Pandecoco Pack',       'BREAD',          33,    45.00, true, DATE '2026-10-31', NOW()),
  ( 34, 'Pandesal Pack ₱40',    'BREAD',          34,    40.00, true, DATE '2026-10-31', NOW()),
  ( 35, 'Pandesal Pack ₱1000',  'BREAD',          35,  1000.00, true, DATE '2026-10-31', NOW()),
  ( 36, 'B-day Cake Rd',        'CAKE',           36,   500.00, true, DATE '2026-10-31', NOW()),
  ( 37, 'B-day Cake Sq',        'CAKE',           37,   530.00, true, DATE '2026-10-31', NOW()),
  ( 38, 'Banana Loaf',          'CAKE',           38,   105.00, true, DATE '2026-10-31', NOW()),
  ( 39, 'Banana Cake Slice',    'CAKE',           39,    28.00, true, DATE '2026-10-31', NOW()),
  ( 40, 'Beehive',              'CAKE',           40,    30.00, true, DATE '2026-10-31', NOW()),
  ( 41, 'Brownies',             'CAKE',           41,    28.00, true, DATE '2026-10-31', NOW()),
  ( 42, 'Butter Cake',          'CAKE',           42,    25.00, true, DATE '2026-10-31', NOW()),
  ( 43, 'Butter Cake Rnd',      'CAKE',           43,   530.00, true, DATE '2026-10-31', NOW()),
  ( 44, 'Butter Cake Sq',       'CAKE',           44,   550.00, true, DATE '2026-10-31', NOW()),
  ( 45, 'Cheese Cake',          'CAKE',           45,    12.00, true, DATE '2026-10-31', NOW()),
  ( 46, 'Choco Cupcake',        'CAKE',           46,    15.00, true, DATE '2026-10-31', NOW()),
  ( 47, 'Choco Cake Rd',        'CAKE',           47,   530.00, true, DATE '2026-10-31', NOW()),
  ( 48, 'Choco Cake Sq',        'CAKE',           48,   560.00, true, DATE '2026-10-31', NOW()),
  ( 49, 'Choco Rolls',          'CAKE',           49,   380.00, true, DATE '2026-10-31', NOW()),
  ( 50, 'Choco Rolls 1/2',      'CAKE',           50,   250.00, true, DATE '2026-10-31', NOW()),
  ( 51, 'Crinkles',             'CAKE',           51,    60.00, true, DATE '2026-10-31', NOW()),
  ( 52, 'Custard Medium',       'CAKE',           52,    32.00, true, DATE '2026-10-31', NOW()),
  ( 53, 'Cheese Bar',           'CAKE',           53,    15.00, true, DATE '2026-10-31', NOW()),
  ( 54, 'Egg pie',              'CAKE',           54,    37.00, true, DATE '2026-10-31', NOW()),
  ( 55, 'Hopia',                'CAKE',           55,     8.00, true, DATE '2026-10-31', NOW()),
  ( 56, 'Jelly Roll',           'CAKE',           56,    17.00, true, DATE '2026-10-31', NOW()),
  ( 57, 'Kababayan',            'CAKE',           57,     8.00, true, DATE '2026-10-31', NOW()),
  ( 58, 'Kababayan (pack)',     'CAKE',           58,    50.00, true, DATE '2026-10-31', NOW()),
  ( 59, 'Macaroons',            'CAKE',           59,     6.00, true, DATE '2026-10-31', NOW()),
  ( 60, 'Mini Roll',            'CAKE',           60,    35.00, true, DATE '2026-10-31', NOW()),
  ( 61, 'Mocha Cake Rd',        'CAKE',           61,   520.00, true, DATE '2026-10-31', NOW()),
  ( 62, 'Mocha Cake Sq',        'CAKE',           62,   540.00, true, DATE '2026-10-31', NOW()),
  ( 63, 'Mocha Rolls',          'CAKE',           63,   360.00, true, DATE '2026-10-31', NOW()),
  ( 64, 'Mocha Rolls 1/2',      'CAKE',           64,   215.00, true, DATE '2026-10-31', NOW()),
  ( 65, 'Orange Cake',          'CAKE',           65,    62.00, true, DATE '2026-10-31', NOW()),
  ( 66, 'Pandesal PM',          'BREAD',          66,     3.00, true, DATE '2026-10-31', NOW()),
  ( 67, 'BROWNIES TUB',         'CAKE',           67,   120.00, true, DATE '2026-10-31', NOW()),
  ( 68, 'Sliced Cake Rd',       'CAKE',           68,    30.00, true, DATE '2026-10-31', NOW()),
  ( 69, 'Special Mamon',        'CAKE',           69,    28.00, true, DATE '2026-10-31', NOW()),
  ( 70, 'Spanish Bread ₱8',     'CAKE',           70,     8.00, true, DATE '2026-10-31', NOW()),
  ( 71, 'Ube Bar',              'CAKE',           71,     7.00, true, DATE '2026-10-31', NOW()),
  ( 72, 'Ube Rolls',            'CAKE',           72,   360.00, true, DATE '2026-10-31', NOW()),
  ( 73, 'Ube Rolls 1/2',        'CAKE',           73,   215.00, true, DATE '2026-10-31', NOW()),
  ( 74, 'Yema Rolls',           'CAKE',           74,   360.00, true, DATE '2026-10-31', NOW()),
  ( 75, 'Yema Rolls 1/2',       'CAKE',           75,   215.00, true, DATE '2026-10-31', NOW()),
  ( 76, 'Yema Toast',           'CAKE',           76,    15.00, true, DATE '2026-10-31', NOW()),
  ( 77, 'Sliced Cake (others)', 'CAKE',           77,    85.00, true, DATE '2026-10-31', NOW()),
  ( 78, 'Marble Choco',         'CAKE',           78,   360.00, true, DATE '2026-10-31', NOW()),
  ( 79, 'Bday small',           'CAKE',           79,   405.00, true, DATE '2026-10-31', NOW()),
  ( 80, 'Choco small',          'CAKE',           80,   405.00, true, DATE '2026-10-31', NOW()),
  ( 81, 'Yema Round',           'CAKE',           81,   520.00, true, DATE '2026-10-31', NOW()),
  ( 82, 'Yema Square',          'CAKE',           82,   550.00, true, DATE '2026-10-31', NOW()),
  ( 83, 'Butter small',         'CAKE',           83,   540.00, true, DATE '2026-10-31', NOW()),
  ( 84, 'Yema Roll Slice',      'CAKE',           84,    35.00, true, DATE '2026-10-31', NOW()),
  ( 85, 'Mocha Small',          'CAKE',           85,   405.00, true, DATE '2026-10-31', NOW()),
  ( 86, 'Ube Square',           'CAKE',           86,   550.00, true, DATE '2026-10-31', NOW()),
  ( 87, 'Ube Small',            'CAKE',           87,   405.00, true, DATE '2026-10-31', NOW()),
  ( 88, 'Ube Round',            'CAKE',           88,   520.00, true, DATE '2026-10-31', NOW()),
  ( 89, 'Brazo De Mercedes',    'CAKE',           89,   420.00, true, DATE '2026-10-31', NOW()),
  ( 90, 'Inipit',               'CAKE',           90,    15.00, true, DATE '2026-10-31', NOW()),
  ( 91, 'Banana Cupcake',       'CAKE',           91,    15.00, true, DATE '2026-10-31', NOW()),
  ( 92, 'Pianono',              'CAKE',           92,    15.00, true, DATE '2026-10-31', NOW()),
  ( 93, 'American Bread',       'SPECIAL',        93,     7.00, true, DATE '2026-10-31', NOW()),
  ( 94, 'Binangkal',            'SPECIAL',        94,     8.00, true, DATE '2026-10-31', NOW()),
  ( 95, 'Butchi / Buko Slice',  'SPECIAL',        95,    12.00, true, DATE '2026-10-31', NOW()),
  ( 96, 'Cheese Bread',         'SPECIAL',        96,    60.00, true, DATE '2026-10-31', NOW()),
  ( 97, 'Cheese Doughnut',      'SPECIAL',        97,    17.00, true, DATE '2026-10-31', NOW()),
  ( 98, 'Cheese Roll',          'SPECIAL',        98,    13.00, true, DATE '2026-10-31', NOW()),
  ( 99, 'Cinnamon loaf',        'SPECIAL',        99,    65.00, true, DATE '2026-10-31', NOW()),
  (100, 'Cookies Choco',        'SPECIAL',       100,     7.00, true, DATE '2026-10-31', NOW()),
  (101, 'Ham & Chiz Orig',      'SPECIAL',       101,    16.00, true, DATE '2026-10-31', NOW()),
  (102, 'Monggo Loaf',          'SPECIAL',       102,    62.00, true, DATE '2026-10-31', NOW()),
  (103, 'Toasted Siopao',       'SPECIAL',       103,    15.00, true, DATE '2026-10-31', NOW()),
  (104, 'Pudding',              'SPECIAL',       104,    10.00, true, DATE '2026-10-31', NOW()),
  (105, 'Sampaloc',             'SPECIAL',       105,     7.00, true, DATE '2026-10-31', NOW()),
  (106, 'Spl Ensaymada B',      'SPECIAL',       106,   150.00, true, DATE '2026-10-31', NOW()),
  (107, 'Bibingka',             'SPECIAL',       107,    25.00, true, DATE '2026-10-31', NOW()),
  (108, 'Ube Loaf',             'SPECIAL',       108,    62.00, true, DATE '2026-10-31', NOW()),
  (109, 'Kalihim',              'SPECIAL',       109,    10.00, true, DATE '2026-10-31', NOW()),
  (110, 'Snowball',             'SPECIAL',       110,    12.00, true, DATE '2026-10-31', NOW()),
  (111, 'Hawaiian Pizza',       'SPECIAL',       111,    30.00, true, DATE '2026-10-31', NOW()),
  (112, 'Rolyo',                'SPECIAL',       112,    12.00, true, DATE '2026-10-31', NOW()),
  (113, 'Ube Special Semada',   'SPECIAL',       113,    28.00, true, DATE '2026-10-31', NOW()),
  (114, 'Ham Pork Floss',       'SPECIAL',       114,    39.00, true, DATE '2026-10-31', NOW()),
  (115, 'Pandesiosa',           'SPECIAL',       115,    62.00, true, DATE '2026-10-31', NOW()),
  (116, 'Ham and Cheese Spl',   'SPECIAL',       116,    28.00, true, DATE '2026-10-31', NOW()),
  (117, 'Bavarian',             'SPECIAL',       117,    25.00, true, DATE '2026-10-31', NOW()),
  (118, 'Dinner Roll',          'SPECIAL',       118,    70.00, true, DATE '2026-10-31', NOW()),
  (119, 'Torta',                'SPECIAL',       119,    15.00, true, DATE '2026-10-31', NOW()),
  (120, 'Choco buns',           'SPECIAL',       120,    17.00, true, DATE '2026-10-31', NOW()),
  (121, 'Mexico b',             'SPECIAL',       121,    18.00, true, DATE '2026-10-31', NOW()),
  (122, 'Bonette ₱30',          'SPECIAL',       122,    30.00, true, DATE '2026-10-31', NOW()),
  (123, 'Custard creme',        'SPECIAL',       123,   105.00, true, DATE '2026-10-31', NOW()),
  (124, 'Monggo roll',          'SPECIAL',       124,    15.00, true, DATE '2026-10-31', NOW()),
  (125, 'Ube roll',             'SPECIAL',       125,    15.00, true, DATE '2026-10-31', NOW()),
  (126, 'Bonette ₱8',           'SPECIAL',       126,     8.00, true, DATE '2026-10-31', NOW()),
  (127, 'Mushroom',             'SPECIAL',       127,    35.00, true, DATE '2026-10-31', NOW()),
  (128, 'Lambingan',            'SPECIAL',       128,    10.00, true, DATE '2026-10-31', NOW()),
  (129, 'Butter Cookies',       'SPECIAL',       129,   120.00, true, DATE '2026-10-31', NOW()),
  (130, 'Otap',                 'SPECIAL',       130,     5.00, true, DATE '2026-10-31', NOW()),
  (131, 'Merengue',             'SPECIAL',       131,    30.00, true, DATE '2026-10-31', NOW()),
  (132, 'Litro ₱10',            'MISCELLANEOUS', 132,    10.00, true, DATE '2026-10-31', NOW()),
  (133, 'Kasalo ₱10',           'MISCELLANEOUS', 133,    10.00, true, DATE '2026-10-31', NOW()),
  (134, '8oz',                  'MISCELLANEOUS', 134,     5.00, true, DATE '2026-10-31', NOW()),
  (135, 'Cobra ₱5',             'MISCELLANEOUS', 135,     5.00, true, DATE '2026-10-31', NOW()),
  (136, 'Vitamilk ₱5',          'MISCELLANEOUS', 136,     5.00, true, DATE '2026-10-31', NOW()),
  (137, 'Vitamilk ₱25',         'MISCELLANEOUS', 137,    25.00, true, DATE '2026-10-31', NOW()),
  (138, 'Solo',                 'MISCELLANEOUS', 138,    20.00, true, DATE '2026-10-31', NOW()),
  (139, 'Nestea',               'MISCELLANEOUS', 139,    25.00, true, DATE '2026-10-31', NOW()),
  (140, 'C2 350ml',             'MISCELLANEOUS', 140,    30.00, true, DATE '2026-10-31', NOW()),
  (141, 'Dari Crème',           'MISCELLANEOUS', 141,    52.00, true, DATE '2026-10-31', NOW()),
  (142, 'Tetra',                'MISCELLANEOUS', 142,    25.00, true, DATE '2026-10-31', NOW()),
  (143, 'P Juice',              'MISCELLANEOUS', 143,    32.00, true, DATE '2026-10-31', NOW()),
  (144, 'Chuckie',              'MISCELLANEOUS', 144,    37.00, true, DATE '2026-10-31', NOW()),
  (145, 'Powerade',             'MISCELLANEOUS', 145,    18.00, true, DATE '2026-10-31', NOW()),
  (146, 'Boost',                'MISCELLANEOUS', 146,    30.00, true, DATE '2026-10-31', NOW()),
  (147, 'Mineral Big',          'MISCELLANEOUS', 147,    20.00, true, DATE '2026-10-31', NOW()),
  (148, 'Mineral Sm',           'MISCELLANEOUS', 148,    15.00, true, DATE '2026-10-31', NOW()),
  (149, 'Cobra ₱20',            'MISCELLANEOUS', 149,    20.00, true, DATE '2026-10-31', NOW()),
  (150, 'Kasalo ₱35',           'MISCELLANEOUS', 150,    35.00, true, DATE '2026-10-31', NOW()),
  (151, 'Litro ₱45',            'MISCELLANEOUS', 151,    45.00, true, DATE '2026-10-31', NOW()),
  (152, '1.5',                  'MISCELLANEOUS', 152,    77.00, true, DATE '2026-10-31', NOW()),
  (153, 'Gatorade',             'MISCELLANEOUS', 153,    35.00, true, DATE '2026-10-31', NOW()),
  (154, 'Pulpy',                'MISCELLANEOUS', 154,    18.00, true, DATE '2026-10-31', NOW()),
  (155, 'Pepsi / Mdew',         'MISCELLANEOUS', 155,    20.00, true, DATE '2026-10-31', NOW()),
  (156, 'Peanut Butter',        'MISCELLANEOUS', 156,    80.00, true, DATE '2026-10-31', NOW()),
  (157, 'Zest O',               'MISCELLANEOUS', 157,    12.00, true, DATE '2026-10-31', NOW()),
  (158, 'Fuze',                 'MISCELLANEOUS', 158,    15.00, true, DATE '2026-10-31', NOW()),
  (159, 'Wilkins Big',          'MISCELLANEOUS', 159,    20.00, true, DATE '2026-10-31', NOW()),
  (160, 'Wilkins Sm',           'MISCELLANEOUS', 160,    15.00, true, DATE '2026-10-31', NOW()),
  (161, 'Boost Sm',             'MISCELLANEOUS', 161,    15.00, true, DATE '2026-10-31', NOW()),
  (162, 'Chuckie Sm',           'MISCELLANEOUS', 162,    23.00, true, DATE '2026-10-31', NOW()),
  (163, 'Yakult',               'MISCELLANEOUS', 163,    13.00, true, DATE '2026-10-31', NOW()),
  (164, 'Sakto/Swakto',         'MISCELLANEOUS', 164,    17.00, true, DATE '2026-10-31', NOW()),
  (165, 'Mismo',                'MISCELLANEOUS', 165,    25.00, true, DATE '2026-10-31', NOW()),
  (166, '8oz Softdrinks',       'MISCELLANEOUS', 166,    15.00, true, DATE '2026-10-31', NOW()),
  (167, 'Drum',                 'MISCELLANEOUS', 167,   280.00, true, DATE '2026-10-31', NOW()),
  (168, 'Real Leaf',            'MISCELLANEOUS', 168,    32.00, true, DATE '2026-10-31', NOW()),
  (169, 'Predator',             'MISCELLANEOUS', 169,    22.00, true, DATE '2026-10-31', NOW()),
  (170, 'Peanut Butter XL',     'MISCELLANEOUS', 170,   130.00, true, DATE '2026-10-31', NOW()),
  (171, 'Peanut Butter L',      'MISCELLANEOUS', 171,   100.00, true, DATE '2026-10-31', NOW());

SELECT setval(pg_get_serial_sequence('"Product"', 'id'), COALESCE(MAX(id), 1)) FROM "Product";

COMMIT;

-- Verify:
--   SELECT COUNT(*) FROM "Product";                                        -- 171
--   SELECT name FROM "Product" GROUP BY name HAVING COUNT(*) > 1;          -- no rows
