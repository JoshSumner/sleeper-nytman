import unittest
from build_player_intelligence_local_preview import convert

BASE = {'prototypeOnly': True, 'reviewOnly': True, 'publicationAllowed': False,
        'playerOutlooks': [{'playerId':'8183','summary':'Reported limited in practice.',
        'summarySupportingSources':[{'url':'https://bsky.app/profile/example.bsky.social/post/123',
        'account':'Example', 'publishedAt':'2026-12-11T20:00:00Z'}]}]}

class PreviewConversionTests(unittest.TestCase):
    def test_public_conversion_requires_explicit_flag(self):
        result=convert(BASE,2026,14,publish=True)
        self.assertTrue(result['publicationAllowed'])
        self.assertFalse(result['reviewOnly'])
        self.assertEqual(len(result['players']),1)

    def test_valid_record(self):
        out=convert(BASE,2026,14)
        self.assertEqual(out['players']['8183']['sources'][0]['account'],'Example')
        self.assertFalse(out['publicationAllowed'])
    def test_invalid_publication(self):
        with self.assertRaises(ValueError): convert({**BASE,'publicationAllowed':True},2026,14)
    def test_bad_url_ignored(self):
        data={**BASE,'playerOutlooks':[{**BASE['playerOutlooks'][0],
              'summarySupportingSources':[{'url':'https://evil.example/post/123','publishedAt':'2026-12-11T20:00:00Z'}]}]}
        self.assertEqual(convert(data,2026,14)['players']['8183']['sources'],[])
    def test_duplicate_id_rejected(self):
        with self.assertRaises(ValueError): convert({**BASE,'playerOutlooks':BASE['playerOutlooks']*2},2026,14)
    def test_no_summary_withheld(self):
        data={**BASE,'playerOutlooks':[{'playerId':'8183','summary':None}]}
        self.assertEqual(convert(data,2026,14)['players'],{})

if __name__=='__main__': unittest.main()
