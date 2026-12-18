"""Domain hataları. Sahip: Damla.

Domain katmanı HTTP bilmez; bu hataları core/main.py durum koduna çevirir.
"""


class Bulunamadi(Exception):
    """İstenen kayıt yok → 404."""


class Cakisma(Exception):
    """İstek mevcut durumla çelişiyor → 409."""


class GecersizTarife(Cakisma):
    """Tarife kuralları kesintisiz bir zincir oluşturmuyor → 409.

    `Cakisma`'nın alt sınıfı: veri tutarsızlığı istemcinin isteğiyle değil otoparkın
    kayıtlı tarifesiyle çelişir; main.py'deki 409 işleyicisi bunu da yakalar.
    """
