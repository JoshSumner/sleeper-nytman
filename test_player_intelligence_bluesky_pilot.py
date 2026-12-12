import unittest
from datetime import datetime, timezone
from player_intelligence_bluesky_pilot import window_start, process, collect_account, ACCOUNTS

NOW = datetime(2026, 12, 11, 18, tzinfo=timezone.utc)
DIR = {'11566': {'full_name':'Jayden Daniels','team':'WAS'}, '222':{'full_name':'Quinshon Judkins','team':'CLE'}}

def post(handle, text, stamp='2026-12-10T15:00:00Z', rkey='a', reason=None):
    return {'post': {'uri':'at://did:plc:'+handle.replace('.','')+'/app.bsky.feed.post/'+rkey,
        'author': {'handle':handle, 'did':'did:plc:'+handle.replace('.','')},
        'record': {'text':text, 'createdAt':stamp}}, 'reason':reason}

class BlueskyPilotTests(unittest.TestCase):
    def test_monday_cutoff(self):
        self.assertEqual(window_start(NOW).isoformat(), '2026-12-07T11:00:00+00:00')
    def test_before_monday_five_uses_previous_week(self):
        self.assertEqual(window_start(datetime(2026,12,7,10,tzinfo=timezone.utc)).day,30)
    def test_matching(self):
        a=ACCOUNTS[0]; result=process({a:[post(a,'Quinshon Judkins ruled out for the game')]},DIR,NOW)
        self.assertEqual(result['factGroups'][0]['playerId'],'222')
    def test_multiple_reports_not_independent(self):
        a,b=ACCOUNTS[:2]; result=process({a:[post(a,'Quinshon Judkins ruled out for the game',rkey='a')],b:[post(b,'Quinshon Judkins will not play',rkey='b')]},DIR,NOW)
        self.assertEqual(result['factGroups'][0]['reportingAccounts'],2)
        self.assertEqual(result['factGroups'][0]['independentConfirmations'],0)
    def test_conflicting(self):
        a,b=ACCOUNTS[:2]; result=process({a:[post(a,'Quinshon Judkins ruled out for the game',rkey='a')],b:[post(b,'Quinshon Judkins cleared to play',rkey='b')]},DIR,NOW)
        self.assertEqual(len(result['conflicts']),1)
    def test_no_player_guessing(self):
        a=ACCOUNTS[0]; result=process({a:[post(a,'A Browns running back ruled out for the game')]},DIR,NOW)
        self.assertFalse(result['factGroups'])
    def test_reposts_excluded(self):
        a=ACCOUNTS[0]; result=process({a:[post(a,'Quinshon Judkins ruled out for the game',reason={'$type':'app.bsky.feed.defs#reasonRepost'})]},DIR,NOW)
        self.assertFalse(result['factGroups'])
    def test_outside_window(self):
        a=ACCOUNTS[0]; result=process({a:[post(a,'Quinshon Judkins ruled out for the game',stamp='2026-12-06T15:00:00Z')]},DIR,NOW)
        self.assertFalse(result['factGroups'])
    def test_duplicate_uri(self):
        a=ACCOUNTS[0]; x=post(a,'Quinshon Judkins ruled out for the game'); result=process({a:[x,x]},DIR,NOW)
        self.assertEqual(result['diagnostics']['withheldReasons']['duplicate_post'],1)
    def test_invalid_timestamp(self):
        a=ACCOUNTS[0]; result=process({a:[post(a,'Quinshon Judkins ruled out for the game',stamp='bad')]},DIR,NOW)
        self.assertFalse(result['factGroups'])
    def test_not_reproduce_text(self):
        a=ACCOUNTS[0]; result=process({a:[post(a,'Quinshon Judkins ruled out for the game')]},DIR,NOW)
        self.assertNotIn('Quinshon Judkins ruled out for the game',str(result))
    def test_seven_accounts(self):
        self.assertEqual(len(ACCOUNTS), 7)
        self.assertIn('adamscheftermirror.bsky.social', ACCOUNTS)
    def test_names_in_review_output(self):
        a=ACCOUNTS[0]; result=process({a:[post(a,'Quinshon Judkins ruled out for the game')]},DIR,NOW)
        self.assertEqual(result['factGroups'][0]['playerName'], 'Quinshon Judkins')
        self.assertEqual(result['playerTimelines'][0]['playerName'], 'Quinshon Judkins')
    def test_mirror_not_independent(self):
        a='adamscheftermirror.bsky.social'; b=ACCOUNTS[0]
        result=process({a:[post(a,'Quinshon Judkins ruled out for the game')], b:[post(b,'Quinshon Judkins ruled out for the game',rkey='z')]},DIR,NOW)
        self.assertEqual(result['factGroups'][0]['reportingAccounts'],2)
        self.assertEqual(result['factGroups'][0]['independentConfirmations'],0)
        self.assertTrue(result['factGroups'][0]['mirrorOrRepublisherPresent'])
    def test_practice_updates_separate_publication_days(self):
        a=ACCOUNTS[0]
        result=process({a:[post(a,'Quinshon Judkins did not practice',stamp='2026-12-09T16:00:00Z',rkey='x'),post(a,'Quinshon Judkins limited in practice',stamp='2026-12-10T16:00:00Z',rkey='y')]},DIR,NOW)
        self.assertEqual(len(result['playerTimelines'][0]['events']),2)
        self.assertEqual([e['practiceDate'] for e in result['playerTimelines'][0]['events']], ['2026-12-09','2026-12-10'])
    def test_multiple_players_diagnostic(self):
        a=ACCOUNTS[0]
        result=process({a:[post(a,'Quinshon Judkins and Jayden Daniels ruled out for the game')]},DIR,NOW)
        self.assertEqual(result['diagnostics']['withheldReasons']['multiple_player_matches'],1)
    def test_surname_only_diagnostic(self):
        a=ACCOUNTS[0]
        result=process({a:[post(a,'Judkins ruled out for the game')]},DIR,NOW)
        self.assertEqual(result['diagnostics']['withheldReasons']['surname_only_or_incomplete_name'],1)
    def test_conflict_remains_unresolved_in_timeline(self):
        a,b=ACCOUNTS[:2]
        result=process({a:[post(a,'Quinshon Judkins ruled out for the game',rkey='x')],b:[post(b,'Quinshon Judkins cleared to play',rkey='y')]},DIR,NOW)
        self.assertEqual(result['playerTimelines'][0]['availabilityResolution'],'supplemental_differing_reports')

    def test_pagination_with_zero_in_window(self):
        a=ACCOUNTS[0]; calls=[]
        class Response:
            def __init__(self,url,payload): self.url=url; self.payload=payload
            def __enter__(self):return self
            def __exit__(self,*args):return None
            def geturl(self):return self.url
            def read(self,n):return self.payload
        import json
        def opener(req,timeout):
            calls.append(req.full_url)
            payload={'feed':[post(a,'not injury',stamp='2026-12-10T12:00:00Z',rkey='x')], 'cursor':'next'} if len(calls)==1 else {'feed':[post(a,'old',stamp='2026-12-01T12:00:00Z',rkey='y')]}
            return Response(req.full_url,json.dumps(payload).encode())
        items,status=collect_account(a,NOW,opener)
        self.assertEqual(len(calls),2)
        self.assertEqual(status,'window_reached')

if __name__=='__main__': unittest.main()

class BlueskyOutlookTests(unittest.TestCase):
    def test_reported_not_confirmed(self):
        a=ACCOUNTS[0]
        result=process({a:[post(a,'Quinshon Judkins ruled out for the game')]},DIR,NOW)
        outlook=result['playerOutlooks'][0]
        self.assertEqual(outlook['status'],'unverified_reported_claim')
        self.assertIn('A Bluesky account reported',outlook['summary'])
        self.assertFalse(outlook['claimsVerified'])
        self.assertEqual(len(outlook['sources']),1)
    def test_multiple_sources_retained_not_independent(self):
        a,b=ACCOUNTS[:2]
        result=process({a:[post(a,'Quinshon Judkins ruled out for the game',rkey='a')],b:[post(b,'Quinshon Judkins ruled out for the game',rkey='b')]},DIR,NOW)
        outlook=result['playerOutlooks'][0]
        self.assertEqual(outlook['reportingAccounts'],2)
        self.assertEqual(len(outlook['sources']),2)
        self.assertEqual(outlook['independentConfirmations'],0)
    def test_conflicting_availability_retained_with_attribution(self):
        a,b=ACCOUNTS[:2]
        result=process({a:[post(a,'Quinshon Judkins ruled out for the game',stamp='2026-12-09T15:00:00Z',rkey='a')],b:[post(b,'Quinshon Judkins cleared to play',stamp='2026-12-10T15:00:00Z',rkey='b')]},DIR,NOW)
        outlook=result['playerOutlooks'][0]
        self.assertIn('differing availability claims',outlook['summary'])
        self.assertIn('ruled out',outlook['summary'])
        self.assertIn('cleared to play',outlook['summary'])
        self.assertTrue(outlook['hasDifferingAvailabilityReports'])
        self.assertFalse(outlook['eventDatesVerified'])
        self.assertFalse(outlook['officialDesignationVerified'])
        self.assertEqual(outlook['status'],'supplemental_differing_reports')
        self.assertEqual(len(outlook['sources']),2)
    def test_different_practice_reports_do_not_invent_practice_date(self):
        a=ACCOUNTS[0]
        result=process({a:[post(a,'Quinshon Judkins did not practice',stamp='2026-12-09T15:00:00Z',rkey='a'),post(a,'Quinshon Judkins limited in practice',stamp='2026-12-10T15:00:00Z',rkey='b')]},DIR,NOW)
        outlook=result['playerOutlooks'][0]
        self.assertIn('limited in practice',outlook['summary'])
        self.assertNotIn('Wednesday',outlook['summary'])
        self.assertFalse(outlook['practiceDateVerified'])
    def test_no_matched_player_means_no_outlook(self):
        a=ACCOUNTS[0]
        result=process({a:[post(a,'Judkins ruled out for the game')]},DIR,NOW)
        self.assertEqual(result['playerOutlooks'],[])
    def test_mirror_account_keeps_unverified_independence(self):
        a='adamscheftermirror.bsky.social'
        result=process({a:[post(a,'Quinshon Judkins ruled out for the game')]},DIR,NOW)
        outlook=result['playerOutlooks'][0]
        self.assertEqual(outlook['sources'][0]['sourceRole'],'mirror_or_republisher')
        self.assertFalse(outlook['sources'][0]['independenceVerified'])
    def test_no_publication_flags(self):
        a=ACCOUNTS[0]
        result=process({a:[post(a,'Quinshon Judkins ruled out for the game')]},DIR,NOW)
        self.assertFalse(result['publicationAllowed'])
        self.assertTrue(result['reviewOnly'])
        self.assertFalse(result['sourceClaimsVerifiedByPipeline'])

class BlueskyNegationTests(unittest.TestCase):
    def test_not_ruled_out_is_withheld(self):
        a=ACCOUNTS[0]
        result=process({a:[post(a,'Quinshon Judkins not ruled out for the game')]},DIR,NOW)
        self.assertFalse(result['playerOutlooks'])
        self.assertEqual(result['diagnostics']['withheldReasons']['negated_or_hypothetical_claim'],1)
    def test_not_cleared_is_withheld(self):
        a=ACCOUNTS[0]
        result=process({a:[post(a,'Quinshon Judkins has not been cleared to play')]},DIR,NOW)
        self.assertFalse(result['playerOutlooks'])

class SupplementalReportingTests(unittest.TestCase):
    def test_emanuel_wilson_seattle_directory_accepted(self):
        a = ACCOUNTS[0]
        directory = {'999': {'full_name': 'Emanuel Wilson', 'team': 'SEA'}}
        result = process({a: [post(a, 'Emanuel Wilson ruled out for the game')]}, directory, NOW)
        self.assertEqual(result['playerOutlooks'][0]['team'], 'SEA')
        self.assertEqual(result['playerOutlooks'][0]['playerId'], '999')

    def test_differing_reports_keep_all_supporting_urls(self):
        a, b = ACCOUNTS[:2]
        result = process({a: [post(a, 'Jayden Daniels ruled out for the game', rkey='x')],
                          b: [post(b, 'Jayden Daniels cleared to play', rkey='y')]}, DIR, NOW)
        outlook = result['playerOutlooks'][0]
        self.assertEqual(len(outlook['summarySupportingSources']), 2)
        self.assertEqual(outlook['independentConfirmations'], 0)
        self.assertEqual(len(outlook['summary'].split('. ')), 1)

    def test_three_differing_statuses_do_not_invent_order(self):
        a,b,c = ACCOUNTS[:3]
        result = process({a:[post(a,'Quinshon Judkins ruled out for the game',rkey='x')],
                          b:[post(b,'Quinshon Judkins listed as questionable',rkey='y')],
                          c:[post(c,'Quinshon Judkins cleared to play',rkey='z')]},DIR,NOW)
        outlook = result['playerOutlooks'][0]
        self.assertIn('differing availability claims',outlook['summary'])
        self.assertEqual(len(outlook['summarySupportingSources']), 3)
        self.assertNotIn('subsequently',outlook['summary'])

    def test_single_report_not_promoted_to_official(self):
        a=ACCOUNTS[0]
        outlook=process({a:[post(a,'Jayden Daniels cleared to play')]},DIR,NOW)['playerOutlooks'][0]
        self.assertFalse(outlook['officialDesignationVerified'])
        self.assertIn('account reported',outlook['summary'])
