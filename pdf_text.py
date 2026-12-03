"""Page-local text and link layers for the raster PDF preview."""
import math
import pymupdf


def page_links(page):
    document = page.parent
    links = []
    link = page.first_link
    while link:
        uri = link.uri or ''
        rect = link.rect & page.rect
        link = link.next
        if rect.is_empty:
            continue
        if uri.startswith('#'):
            # MuPDF resolves both explicit page destinations and LaTeX named
            # destinations into the displayed (cropped, rotated) page space.
            index, x, y = document.resolve_link(uri)
            if not 0 <= index < len(document):
                continue
            size = document[index].rect
            target = {'page': index + 1,
                      'x': x / size.width if math.isfinite(x) and size.width else 0,
                      'y': y / size.height if math.isfinite(y) and size.height else 0}
        elif uri.lower().startswith(('https://', 'http://', 'mailto:')):
            target = {'url': uri}
        else:
            continue
        links.append({'rect': list(rect), **target})
    return links


def page_text(page):
    # Keep PDF content order (rather than sorting across columns) and omit image
    # payloads. Character boxes keep selection aligned with justified text.
    data=page.get_text('rawdict',flags=pymupdf.TEXTFLAGS_RAWDICT & ~pymupdf.TEXT_PRESERVE_IMAGES)
    blocks=[]
    for block in data['blocks']:
        if block['type']!=0:continue
        lines=[]
        for line in block['lines']:
            chars=[]
            for span in line['spans']:
                for char in span['chars']:
                    rect=pymupdf.Rect(char['bbox'])*page.rotation_matrix
                    if rect.is_empty:continue
                    chars.append([char['c'],*[round(v,4) for v in rect]])
            if chars:lines.append(chars)
        if lines:blocks.append(lines)
    return {'width':page.rect.width,'height':page.rect.height,'blocks':blocks,'links':page_links(page)}
