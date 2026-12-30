-- AI phân tích từng website: nội dung là gì, ngành nghề, phong cách thiết kế.
-- { summary, industry, industry_tags[], site_type, style, style_tags[], pages_used, model, at }
alter table sites add column if not exists ai_analysis jsonb;
