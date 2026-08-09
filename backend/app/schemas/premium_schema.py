from __future__ import annotations

from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, EmailStr, Field


PremiumCurrency = Literal["GBP", "USD", "EUR"]
PremiumInterval = Literal["weekly", "monthly", "yearly"]
StripeMode = Literal["test", "live"]
PremiumStatus = Literal["active", "cancelled", "manual"]


class PremiumFaq(BaseModel):
    question: str
    answer: str


class PremiumSettings(BaseModel):
    premiumEnabled: bool = True
    premiumPrice: float = 3.95
    premiumWeeklyPrice: float = 0.95
    premiumMonthlyPrice: float = 3.95
    premiumYearlyPrice: float = 19.95
    premiumYearlyDiscountPercentage: int = 58
    cvOptimizerDailyLimitEnabled: bool = True
    atsCheckerDailyLimitEnabled: bool = True
    coverLetterDailyLimitEnabled: bool = False
    premiumToolsOnly: bool = False
    cvOptimizerPremiumOnly: bool = True
    atsCheckerPremiumOnly: bool = True
    coverLetterPremiumOnly: bool = True
    freeDailyToolLimit: int = 3
    premiumCurrency: PremiumCurrency = "GBP"
    premiumInterval: PremiumInterval = "monthly"
    stripeMode: StripeMode = "live"
    premiumName: str = "CVOPTIMIZER Pro"
    premiumDescription: str = "Unlimited CV optimization, ATS tools, premium templates, and an ad-free experience."
    premiumFeatures: List[str] = Field(default_factory=list)
    premiumCategories: List[str] = Field(default_factory=list)
    freeCategories: List[str] = Field(default_factory=list)
    adsEnabled: bool = True
    premiumUsersAdFree: bool = True
    premiumFaqs: List[PremiumFaq] = Field(default_factory=list)


class CreateCheckoutRequest(BaseModel):
    uid: str
    email: EmailStr
    interval: PremiumInterval = "monthly"
    currency: PremiumCurrency = "GBP"


class CreateCheckoutResponse(BaseModel):
    checkout_url: str
    subscription_id: Optional[str] = None
    customer_id: str
    price_id: str


class PremiumWebhookResponse(BaseModel):
    received: bool = True
    event_id: Optional[str] = None
    event_type: Optional[str] = None


class CancelSubscriptionResponse(BaseModel):
    success: bool = True
    subscription_id: str
    cancel_at_period_end: bool = True
    current_period_end: Optional[datetime] = None


class PremiumSubscriptionRecord(BaseModel):
    isPremium: bool
    premiumSource: Optional[str] = None
    premiumSince: Optional[datetime] = None
    premiumExpiry: Optional[datetime] = None
    premiumInterval: Optional[PremiumInterval] = None
    subscriptionId: Optional[str] = None
    subscriptionStatus: Optional[PremiumStatus] = None
    updatedAt: Optional[datetime] = None
