#include <stdexcept>

class BankKonto {
    double stand_ = 0;
    int buchungen_ = 0;

public:
    void einzahlen(double betrag);
    bool abheben(double betrag);
    double kontostand() const;
};

void BankKonto::einzahlen(double betrag) {
    if (betrag < 0) {
        throw std::invalid_argument("Negativer Betrag");
    }
    stand_ = stand_ + betrag;
    ++buchungen_;
}

bool BankKonto::abheben(double betrag) {
    if (stand_ - betrag < 0) {
        return false;
    }
    stand_ = stand_ - betrag;
    ++buchungen_;
    return true;
}

double BankKonto::kontostand() const {
    return stand_;
}
