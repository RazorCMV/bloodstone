# Bases

The seed box, as it is in its own file:

![[Seeds.base#Still to sow]]

A base can also be written in a note:

```base
filters:
  and:
    - file.hasTag("quick")
views:
  - type: table
    name: Quick ones
    order:
      - file.name
      - days
      - sown
    sort:
      - property: days
        direction: ASC
```

This one asks for something that does not exist:

```base
filters: file.isNice()
views:
  - type: table
    name: Table
```
