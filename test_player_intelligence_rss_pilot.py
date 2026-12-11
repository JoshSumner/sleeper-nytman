import unittest
from pathlib import Path
from player_intelligence_rss_pilot import extract, generate

DIR = {'11566': {'full_name':'Jayden Daniels','team':'WAS'}, '999':{'full_name':'Jayden Daniels','team':'SF'}}
START='2026-12-07T00:00:00Z'; END='2026-12-11T00:00:00Z'

def feed(title='Jayden Daniels cleared to play', link='https://www.commanders.com/news/sample', date='Thu, 10 Dec 2026 12:00:00 GMT'):
    return f'<rss version="2.0"><channel><item><title>{title}</title><link>{link}</link><pubDate>{date}</pubDate></item></channel></rss>'.encode()

class PilotTests(unittest.TestCase):
    def parse(self, data, directory=DIR, team='WAS'):
        return extract(data, team, 'www.commanders.com', directory, START, END)
    def test_recognized(self):
        events, diag=self.parse(feed()); self.assertEqual(len(events),1); self.assertEqual(events[0]['playerId'],'11566'); self.assertEqual(diag['recognized'],1)
    def test_generic_withheld(self): self.assertFalse(self.parse(feed('Injury report: Daniels and others'))[0])
    def test_wrong_team(self):
        with self.assertRaises(ValueError): self.parse(feed(), team='SF')
    def test_ambiguous(self):
        d={**DIR,'888':{'full_name':'Jayden Daniels','team':'WAS'}}
        self.assertFalse(self.parse(feed(),directory=d)[0])
    def test_stale(self): self.assertEqual(self.parse(feed(date='Mon, 30 Nov 2026 12:00:00 GMT'))[1]['outside_window'],1)
    def test_bad_host(self): self.assertFalse(self.parse(feed(link='https://evil.example/news'))[0])
    def test_no_date(self): self.assertFalse(self.parse(feed(date=''))[0])
    def test_unsupported_claim(self): self.assertFalse(self.parse(feed('Jayden Daniels is probably cleared to play'))[0])
    def test_entity_block(self):
        with self.assertRaises(ValueError): self.parse(b'<!DOCTYPE rss [<!ENTITY x "hi">]><rss/>')
    def test_size_limit(self):
        with self.assertRaises(ValueError): self.parse(b'x'*2_000_001)
    def test_bad_manifest_mode(self):
        with self.assertRaises(ValueError): generate({'fixtureOnly':True,'collectionEnabled':True}, DIR, Path('.'))
    def test_end_to_end(self):
        import json
        p=Path(__file__).parent/'player_intelligence_fixtures/rss_pilot_manifest.json'
        result=generate(json.loads(p.read_text()), DIR, p.parent)
        self.assertEqual(set(result['players']),{'11566'})
        self.assertFalse(result['publicationAllowed'])
        self.assertFalse(result['collectionEnabled'])
    def test_no_double_count(self):
        # Identical records in the same feed must not produce two events.
        item=feed().split(b'<item>')[1].split(b'</item>')[0]
        duplicated=b'<rss version="2.0"><channel><item>'+item+b'</item><item>'+item+b'</item></channel></rss>'
        self.assertEqual(len(self.parse(duplicated)[0]),1)

if __name__=='__main__': unittest.main()
