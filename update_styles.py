import re

path = r'e:\openhankog工作区\超级画板\--main\components\ItemCard.tsx'
with open(path, 'r', encoding='utf-8') as f:
    text = f.read()

# 1. & 3. Update rounded-[5px] to rounded-[7px] everywhere (including mindmap and DraggableItem)
text = text.replace('rounded-[5px]', 'rounded-[7px]')

# 2. Remove boxShadow from all items including mindmap
text = re.sub(r',\s*boxShadow:\s*\'var\(--shadow-card\)\'', '', text)

# Remove any remaining standalone boxShadow string if any
text = re.sub(r'boxShadow:\s*\'var\(--shadow-card\)\',\s*', '', text)
text = re.sub(r'boxShadow:\s*\'var\(--shadow-card\)\'', '', text)

# For mindmap node: ensure it matches.
text = text.replace('className=\"border rounded-[7px] transition-all\"', 'className=\"border-2 rounded-[7px] transition-all\"')

# 4. Make card borders thicker: change 'border ' to 'border-2 ' in the main wrappers
text = text.replace(\"'} border rounded-[7px]\", \"'} border-2 rounded-[7px]\")

# Handle image card case
text = text.replace(\"? 'border' : 'bg-transparent'\", \"? 'border-2' : 'bg-transparent'\")

# Handle link card case
text = text.replace(\"? 'ring-2' : 'border'\", \"? 'ring-2' : 'border-2'\")

with open(path, 'w', encoding='utf-8') as f:
    f.write(text)

print('Updated successfully!')
