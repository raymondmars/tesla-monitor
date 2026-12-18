from .fx_rates import FxRates
from .nhtsa_recalls import NhtsaInvestigations, NhtsaRecalls
from .nhtsa_sgo import NhtsaSgoAdas, NhtsaSgoAds
from .registrations import RegistrationsDE, RegistrationsNL, RegistrationsNO, RegistrationsUK
from .sec_deliveries import SecDeliveries
from .sec_financials import SecFinancials
from .sec_update import SecQuarterlyUpdate
from .yahoo_price import YahooPrice

REGISTRY = {c.name: c for c in (SecDeliveries, SecFinancials, SecQuarterlyUpdate, NhtsaSgoAds, NhtsaSgoAdas, NhtsaRecalls, NhtsaInvestigations,
                                  RegistrationsNL, RegistrationsDE, RegistrationsUK, RegistrationsNO, YahooPrice, FxRates)}
