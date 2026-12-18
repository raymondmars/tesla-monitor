from decimal import Decimal
from datetime import date
from pathlib import Path

from tmon.collectors.nhtsa_sgo import latest_versions, month_end, parse_incident_month
from tmon.collectors.sec_deliveries import parse_pd_release, quarter_for_filing

FIX = Path(__file__).parent / "fixtures"


def test_pd_release_table():
    f = parse_pd_release((FIX / "pd_release_sample.htm").read_text())
    assert f.deliveries == {"model_3y": 471930, "other": 23640, "total": 495570}
    assert f.production == {"model_3y": 436718, "other": 22727, "total": 459445}
    assert f.storage_gwh == 11.0


def test_pd_release_rejects_other_html():
    assert parse_pd_release("<html><body><table><tr><td>Revenue</td><td>1</td></tr></table></body></html>") is None


def test_quarter_for_filing():
    assert quarter_for_filing(date(2026, 10, 2)) == (date(2026, 7, 1), date(2026, 9, 30))
    assert quarter_for_filing(date(2026, 1, 2)) == (date(2025, 10, 1), date(2025, 12, 31))
    assert quarter_for_filing(date(2026, 10, 21)) is None  # 财报 8-K
    assert quarter_for_filing(date(2026, 9, 29)) is None


def test_sgo_months_and_versions():
    assert parse_incident_month("NOV-2026") == date(2026, 11, 1)
    assert parse_incident_month("") is None
    assert month_end(date(2026, 2, 1)) == date(2026, 2, 28)
    rows = [{"Report ID": "a", "Report Version": "1"}, {"Report ID": "a", "Report Version": "3"},
            {"Report ID": "b", "Report Version": "1"}]
    assert {k: v["Report Version"] for k, v in latest_versions(rows).items()} == {"a": "3", "b": "1"}


def test_pd_release_old_format_split_digits():
    html = """<table>
    <tr><td>Production</td><td>Deliveries</td></tr>
    <tr><td>Model S/X</td><td>16,411</td><td>16,162</td><td>12%</td></tr>
    <tr><td>Model 3/Y</td><td>242,169</td><td>238,533</td><td>3%</td></tr>
    <tr><td>Total</td><td>258,5<span>8</span> <span>0</span></td><td>254,695</td><td>4%</td></tr>
    </table>"""
    f = parse_pd_release(html)
    assert f.production == {"other": 16411, "model_3y": 242169, "total": 258580}
    assert f.deliveries == {"other": 16162, "model_3y": 238533, "total": 254695}
    assert f.storage_gwh is None


def test_pd_release_2019_labels_dash_and_mwh():
    html = """<p>we deployed 4,053 MWh of energy storage</p><table>
    <tr><td>Model S/X</td><td>-</td><td>2,020</td><td>6%</td></tr>
    <tr><td>Model 3</td><td>72,531</td><td>77,550</td></tr>
    <tr><td>Total</td><td>72,531</td><td>79,570</td></tr></table>"""
    f = parse_pd_release(html)
    assert f.production == {"other": 0, "model_3y": 72531, "total": 72531}
    assert f.deliveries == {"other": 2020, "model_3y": 77550, "total": 79570}
    assert f.storage_gwh == 4.053


def test_sgo_coverage_start():
    from tmon.collectors.nhtsa_sgo import coverage_start
    text = "Report ID,Report Submission Date\na,JUL-2025\nb,JUN-2025\nc,MAR-2026\n"
    assert coverage_start(text) == date(2025, 6, 1)


def test_sgo_merge_prefers_current_file():
    from tmon.collectors.nhtsa_sgo import merge_reports
    archive = [{"Report ID": "a", "Report Version": "3", "v": "old"}, {"Report ID": "b", "Report Version": "1", "v": "old"}]
    current = [{"Report ID": "a", "Report Version": "1", "v": "new"}]
    m = merge_reports([("archive", archive), ("current", current)])
    assert m["a"][0] == "current" and m["a"][1]["v"] == "new"
    assert m["b"][0] == "archive"


def test_recall_parse_models_and_ota():
    from tmon.collectors.nhtsa_recalls import parse_recall
    r = parse_recall({
        "nhtsa_id": "24V935000", "report_received_date": "2024-12-17T00:00:00.000",
        "subject": "TPMS warning", "potentially_affected": "694304",
        "defect_summary": "Tesla is recalling certain 2024 Cybertruck, 2017-2025 Model 3, and 2020-2025 MODEL Y vehicles.",
        "corrective_action": "Tesla will release an over-the-air (OTA) software update, free of charge.",
    })
    assert r["models"] == ["Cybertruck", "Model 3", "Model Y"]
    assert r["ota_remedy"] is True and r["potentially_affected"] == 694304
    assert r["received_date"] == date(2024, 12, 17)


def test_investigations_merge_rows():
    from tmon.collectors.nhtsa_recalls import parse_investigations
    row = "PE24031\tTESLA\t{m}\t{y}\tELECTRICAL SYSTEM:ADAS\tTesla, Inc.\t20241017\t{c}\t\tFSD reduced visibility\tSummary text"
    lines = [row.format(m="MODEL 3", y=2020, c=""), row.format(m="MODEL Y", y=2024, c=""),
             "PE00001\tFORD\tF-150\t2020\tBRAKES\tFord\t20200101\t\t\tx\ty"]
    inv = parse_investigations(lines)
    assert list(inv) == ["PE24031"]
    i = inv["PE24031"]
    assert i["kind"] == "PE" and i["models"] == ["Model 3", "Model Y"] and i["model_years"] == "2020–2024"
    assert i["opened"] == date(2024, 10, 17) and i["closed"] is None


def test_registration_model_key():
    from tmon.collectors.registrations import model_key
    assert model_key("MODEL Y PREMIUM AWD") == "model_y"
    assert model_key("TESLA\xa0MODEL 3") == "model_3"
    assert model_key("Tesla Model Y") == "model_y"
    assert model_key("MODEL S") == "other" and model_key("SONSTIGE") == "other"


def test_parse_kba_generated_workbook():
    import io
    import openpyxl
    from tmon.collectors.registrations import parse_kba
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "FZ 10.1"
    for r in [(None, "Marke", "Modellreihe", "November 2026"),
              (None, "SUZUKI ZUSAMMEN", "", 1266),
              (None, "TESLA", "MODEL 3", 1709), (None, None, "MODEL S", "-"),
              (None, None, "MODEL Y", 4583), (None, "TESLA ZUSAMMEN", "", 6292),
              (None, "TOGG", "T10F", 3), (None, "NEUZULASSUNGEN INSGESAMT", "", 261709)]:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    d = parse_kba(buf.getvalue())
    assert d == {"tesla": 6292, "models": {"model_y": 4583, "model_3": 1709, "other": 0}, "market": 261709}


def test_parse_smmt_minimal():
    from tmon.collectors.registrations import parse_smmt
    html = """
    <table><tr><td></td><td>November</td></tr><tr><td></td><td>2026</td><td>2025</td></tr>
      <tr><td>TOTAL</td><td>159,681</td><td>151,154</td></tr></table>
    <table><tr><td></td><td>November</td><td>% Change</td></tr>
      <tr><td>MARQUE</td><td>2026</td><td>% Market share</td><td>2025</td><td>% Market share</td></tr>
      <tr><td>Tesla</td><td>5,188</td><td>3.2</td><td>3,772</td><td>2.5</td><td>37.5</td></tr></table>
    <table><tr><td></td><td>BEV top ten</td><td></td></tr>
      <tr><td>1</td><td>TESLA&nbsp;MODEL 3</td><td>3,503</td></tr><tr><td>2</td><td>KIA EV3</td><td>2,000</td></tr>
      <tr><td>3</td><td>TESLA MODEL Y</td><td>1,600</td></tr></table>"""
    d = parse_smmt(html, date(2026, 12, 18))
    assert d["month"] == date(2026, 11, 1) and d["tesla"] == 5188 and d["market"] == 159681
    assert d["models"] == {"model_3": 3503, "model_y": 1600, "other": 85} and d["prev_year"] == 3772


def test_parse_ofv_minimal():
    from tmon.collectors.registrations import parse_ofv
    html = """
    <table><caption>De 30 mest registrerte merke- og modellkombinasjonene for personbiler i november 2026</caption>
      <tbody><tr><td>1</td><td>Tesla Model Y</td><td>3 375</td></tr><tr><td>2</td><td>Toyota bZ4X</td><td>900</td></tr>
      <tr><td>3</td><td>Tesla Model 3</td><td>1 000</td></tr></tbody></table>
    <table><caption>Førstegangsregistrerte nye, bruktimporterte og eierskifter for personbiler i november 2026</caption>
      <tbody><tr><td>Førstegangsregistrerte nye</td><td>20 669</td></tr></tbody></table>
    <table><caption>Førstegangsregistrerte nye personbiler per merke — siste dag med tall (16. desember 2026)
      og hittil denne måneden (1. desember 2026 til 16. desember 2026)</caption>
      <tbody><tr><td>Tesla</td><td>212</td><td>12,9 %</td><td>2 731</td><td>18,3 %</td><td>28 629</td><td>17,2 %</td></tr></tbody></table>"""
    d = parse_ofv(html)
    assert d["prev"] == {"month": date(2026, 11, 1), "models": {"model_y": 3375, "model_3": 1000, "other": 0}}
    assert d["prev_market"] == 20669 and d["mtd"] == 2731 and d["ytd"] == 28629 and d["as_of"] == date(2026, 12, 16)


def test_xbrl_instance_and_quarter_derivation():
    from decimal import Decimal
    from tmon.collectors.sec_financials import derive_quarters, parse_instance
    xml = b"""<?xml version="1.0"?>
    <xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:xbrldi="http://xbrl.org/2006/xbrldi"
                xmlns:us-gaap="http://fasb.org/us-gaap/2024" xmlns:srt="http://fasb.org/srt/2024" xmlns:tsla="http://tesla.com/2024">
      <xbrli:context id="q3"><xbrli:entity><xbrli:identifier scheme="x">1</xbrli:identifier></xbrli:entity>
        <xbrli:period><xbrli:startDate>2026-07-01</xbrli:startDate><xbrli:endDate>2026-09-30</xbrli:endDate></xbrli:period></xbrli:context>
      <xbrli:context id="q3auto"><xbrli:entity><xbrli:identifier scheme="x">1</xbrli:identifier>
        <xbrli:segment><xbrldi:explicitMember dimension="srt:ProductOrServiceAxis">tsla:AutomotiveSalesMember</xbrldi:explicitMember></xbrli:segment></xbrli:entity>
        <xbrli:period><xbrli:startDate>2026-07-01</xbrli:startDate><xbrli:endDate>2026-09-30</xbrli:endDate></xbrli:period></xbrli:context>
      <xbrli:context id="two"><xbrli:entity><xbrli:identifier scheme="x">1</xbrli:identifier>
        <xbrli:segment><xbrldi:explicitMember dimension="srt:ProductOrServiceAxis">tsla:AutomotiveSalesMember</xbrldi:explicitMember>
        <xbrldi:explicitMember dimension="us-gaap:StatementBusinessSegmentsAxis">tsla:AutomotiveSegmentMember</xbrldi:explicitMember></xbrli:segment></xbrli:entity>
        <xbrli:period><xbrli:startDate>2026-07-01</xbrli:startDate><xbrli:endDate>2026-09-30</xbrli:endDate></xbrli:period></xbrli:context>
      <xbrli:context id="cash"><xbrli:entity><xbrli:identifier scheme="x">1</xbrli:identifier></xbrli:entity>
        <xbrli:period><xbrli:instant>2026-09-30</xbrli:instant></xbrli:period></xbrli:context>
      <us-gaap:Revenues contextRef="q3" unitRef="usd" decimals="-6">28046000000</us-gaap:Revenues>
      <us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax contextRef="q3auto" unitRef="usd" decimals="-6">20094000000</us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax>
      <us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax contextRef="two" unitRef="usd" decimals="-6">1</us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax>
      <us-gaap:CashAndCashEquivalentsAtCarryingValue contextRef="cash" unitRef="usd" decimals="-6">17000000000</us-gaap:CashAndCashEquivalentsAtCarryingValue>
      <us-gaap:Goodwill contextRef="cash" unitRef="usd" decimals="-6">5</us-gaap:Goodwill>
    </xbrli:xbrl>"""
    facts = {(f["concept"], f["member"]): f for f in parse_instance(xml)}
    assert set(facts) == {("Revenues", ""), ("RevenueFromContractWithCustomerExcludingAssessedTax", "AutomotiveSalesMember"),
                          ("CashAndCashEquivalentsAtCarryingValue", "")}
    assert facts[("CashAndCashEquivalentsAtCarryingValue", "")]["start"] is None

    D = Decimal
    periods = {(date(2025, 1, 1), date(2025, 3, 31)): D(10), (date(2025, 1, 1), date(2025, 6, 30)): D(25),
               (date(2025, 1, 1), date(2025, 9, 30)): D(45), (date(2025, 1, 1), date(2025, 12, 31)): D(70),
               (date(2025, 7, 1), date(2025, 9, 30)): D(20)}
    q = derive_quarters(periods, range(2025, 2026))
    assert q[date(2025, 3, 31)] == (D(10), True) or q[date(2025, 3, 31)][0] == D(10)
    assert q[date(2025, 6, 30)] == (D(15), True)
    assert q[date(2025, 9, 30)] == (D(20), False)
    assert q[date(2025, 12, 31)] == (D(25), True)


def test_parse_quarterly_update():
    from tmon.collectors.sec_update import parse_update
    text = ("Q3 2026 Update F I N A N C I A L S U M M A R Y Q3-2025 Q4-2025 Q1-2026 Q2-2026 Q3-2026 YoY "
            "Total revenues 28,095 24,901 22,387 28,236 28,046 Adjusted EBITDA 4,227 4,154 3,668 3,273 3,900 - "
            "Adjusted EBITDA margin 15.0% 16.7% 16.4% 11.6% 13.9% "
            "Cumulative deliveries(2) (all-time; mil) 8.5 8.9 9.2 9.7 10.2 "
            "Active FSD Subscriptions(3) (mil) 1.04 1.10 1.28 1.48 1.74 Total end of quarter")
    out = parse_update(text)
    assert out["fin.adjusted_ebitda"][date(2026, 9, 30)] == Decimal(3_900_000_000)
    assert out["fin.adjusted_ebitda"][date(2025, 12, 31)] == Decimal(4_154_000_000)
    assert out["award.vehicles_delivered"][date(2026, 9, 30)] == Decimal(10_200_000)
    assert out["fsd.subscribers.active"][date(2025, 9, 30)] == Decimal(1_040_000)


def test_parse_yahoo_chart_skips_open_session():
    from datetime import datetime, timezone
    from tmon.collectors.yahoo_price import parse_chart
    # 2026-12-16 和 2026-12-17 的收盘时间戳（纽约 16:00 = UTC 21:00），外加一个缺失值
    payload = {"chart": {"result": [{
        "timestamp": [1797454800, 1797541200, 1797627600],
        "indicators": {"quote": [{"close": [363.5, 376.03, None]}]}}]}}
    out = parse_chart(payload, datetime(2026, 12, 18, 15, 0, tzinfo=timezone.utc))
    assert out == {date(2026, 12, 16): 363.5, date(2026, 12, 17): 376.03}
    # 纽约时间 17 日下午 3 点（未收盘）时，17 日不写入
    out = parse_chart(payload, datetime(2026, 12, 17, 20, 0, tzinfo=timezone.utc))
    assert date(2026, 12, 17) not in out
