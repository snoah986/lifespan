# Handoffs
## main is red
## For A
- Need: include England and Wales (`england_wales`) in the UK profile's `lawJurisdictions` in `src/world/countries.ts:73`, or have the estate system read England and Wales laws, because the new UK inheritance pack (`content/laws/uk_inheritance_laws_1.json`, C-M2-01) uses the schema's `england_wales` jurisdiction, as do the other 9 England and Wales laws in `content/laws/uk_us_laws_3.json`. Today the UK profile is `['uk', 'greater_london']` (file notes this as a known gap), so these laws never become active and A's `intestacyHeirs` (A-M2-02) cannot see the `spouse_inherits` tags. By ticket C-M2-01.
## For B
## For C
## For the owner
