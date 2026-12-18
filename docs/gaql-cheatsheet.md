# GAQL cheat sheet

Google Ads Query Language looks like SQL but has its own rules. These are the queries the scripts use, plus the gotchas that cost the most time.

## Rules worth knowing

- `cost_micros` is money × 1,000,000. Divide by 1e6 (`adskit.query.money`).
- Selecting a date segment (`segments.date`, `segments.month`) requires a date range in `WHERE`.
- `DURING` only takes named ranges: `LAST_7_DAYS`, `LAST_14_DAYS`, `LAST_30_DAYS`, `THIS_MONTH`, `LAST_MONTH`... Anything else needs `BETWEEN 'YYYY-MM-DD' AND 'YYYY-MM-DD'`.
- Enum values in `WHERE` are strings: `campaign.status = 'ENABLED'`.
- Not every field works with every `FROM` resource. If you get "prohibited field", check the resource's page in the API reference.
- Use `search_stream` for reports: one call, no paging.

## Search terms

```sql
SELECT search_term_view.search_term, campaign.name, ad_group.name,
       metrics.clicks, metrics.cost_micros, metrics.conversions
FROM search_term_view
WHERE segments.date DURING LAST_30_DAYS AND metrics.impressions > 0
ORDER BY metrics.cost_micros DESC
```

## Spend by month

```sql
SELECT segments.month, campaign.name, metrics.cost_micros, metrics.conversions
FROM campaign
WHERE segments.date BETWEEN '2027-01-01' AND '2027-06-30'
```

## Conversion actions and what each recorded

```sql
SELECT conversion_action.name, conversion_action.category, conversion_action.primary_for_goal,
       conversion_action.counting_type, conversion_action.status
FROM conversion_action
WHERE conversion_action.status != 'REMOVED'
```

```sql
SELECT segments.conversion_action_name, metrics.all_conversions
FROM customer
WHERE segments.date DURING LAST_30_DAYS
```

## Keywords by match type

```sql
SELECT campaign.name, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type
FROM keyword_view
WHERE campaign.status = 'ENABLED' AND ad_group_criterion.negative = FALSE
```

## Daily serving (to spot starved campaigns)

```sql
SELECT segments.date, campaign.name, metrics.impressions, metrics.cost_micros
FROM campaign
WHERE segments.date BETWEEN '2027-01-01' AND '2027-01-15' AND campaign.status = 'ENABLED'
```

## Shared negative keyword lists

```sql
SELECT shared_set.resource_name, shared_set.name, shared_set.member_count
FROM shared_set
WHERE shared_set.type = 'NEGATIVE_KEYWORDS'
```

Try queries interactively in the official Query Builder before putting them in code.
