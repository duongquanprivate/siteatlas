-- Hồ sơ kỹ thuật của website do extension ghi nhận khi chụp: font chữ, grid, công nghệ.
-- { fonts: [{ family, share, weights, roles, source }], type: { h1, h2, h3, body },
--   grid: { container, columns, gaps, breakpoints, uses }, tech: [{ name, category }], pages_analyzed, updated_at }
alter table sites add column if not exists profile jsonb;
