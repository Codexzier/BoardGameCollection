#include <iostream>
#include <stdexcept>

double teilen(double a, double b) {
    if (b == 0) {
        throw std::invalid_argument("Division durch 0");
    }
    return a / b;
}

int main() {
    try {
        std::cout << teilen(10, 0) << "\n";
    } catch (const std::invalid_argument& e) {
        std::cerr << "Fehler: " << e.what() << "\n";
        return 1;
    }
    return 0;
}
