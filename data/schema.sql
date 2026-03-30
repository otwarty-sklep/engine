-- Schemat D1 dla sklepu
CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    price INTEGER NOT NULL,  -- grosze (29900 = 299.00 PLN)
    currency TEXT DEFAULT 'PLN',
    image_url TEXT,
    stock INTEGER DEFAULT 0,
    active INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS checkout_sessions (
    id TEXT PRIMARY KEY,
    items TEXT NOT NULL,       -- JSON array of line items
    buyer TEXT,               -- JSON buyer info
    shipping TEXT,            -- JSON shipping option
    status TEXT DEFAULT 'open', -- open, completed, expired
    created_at TEXT DEFAULT (datetime('now')),
    completed_at TEXT
);

CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    checkout_id TEXT NOT NULL,
    items TEXT NOT NULL,       -- JSON array
    buyer TEXT,
    shipping TEXT,
    total INTEGER NOT NULL,    -- grosze
    payment_token TEXT,
    status TEXT DEFAULT 'processing', -- processing, shipped, delivered, returned
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (checkout_id) REFERENCES checkout_sessions(id)
);

-- Przykładowe produkty
INSERT OR IGNORE INTO products (id, title, description, price, image_url, stock) VALUES
('buty-nike-42', 'Nike Air Max 90 (42)', 'Klasyczne buty sportowe Nike Air Max 90, rozmiar 42', 49900, 'https://example.com/nike-air-max-90.jpg', 15),
('koszulka-adidas-m', 'Adidas Originals T-Shirt (M)', 'Bawełniana koszulka Adidas Originals, rozmiar M', 14900, 'https://example.com/adidas-tshirt.jpg', 30),
('plecak-kanken', 'Fjällräven Kånken', 'Kultowy plecak Fjällräven Kånken, kolor granatowy', 34900, 'https://example.com/kanken.jpg', 8),
('sluchawki-sony', 'Sony WH-1000XM5', 'Słuchawki bezprzewodowe z ANC', 129900, 'https://example.com/sony-xm5.jpg', 12),
('zegarek-casio', 'Casio F-91W', 'Klasyczny zegarek cyfrowy Casio', 9900, 'https://example.com/casio-f91w.jpg', 50);
