#include <string>

// size_t ist nie negativ: i >= 0 ist immer wahr -> Endlosschleife
std::string umdrehen(const std::string& text) {
    std::string ergebnis;
    for (std::size_t i = text.size() - 1; i >= 0; i--) {
        ergebnis += text[i];
    }
    return ergebnis;
}
