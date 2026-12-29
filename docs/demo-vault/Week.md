# Week

```dataview
TABLE author, rating
FROM "Reading"
WHERE rating = 5
SORT finished DESC
LIMIT 4
```

## Open

```dataview
TASK
WHERE !completed AND due
```
